// Reader test lab. Generates a fixed set of fictional receipt photos with ground truth, runs the app's extraction on
// them in headless Chrome, and scores every field.
//   node tools/lab.mjs generate                      → samples/generated/*.jpg + cases.json
//   node tools/lab.mjs run cloud|device [filter] [--limit N] [--profile DIR]
//                                                    → samples/eval/<mode>-<time>.json + summary
//   node tools/lab.mjs serve                         → http://localhost:5199/tools/lab.html in your own Chrome:
//                                                      "Run" there reads cases on-device and saves to samples/eval/
//   node tools/lab.mjs report samples/eval/<file>.json
// Headless Chrome can't run Gemini Nano (its on-device model service doesn't start), so on-device runs use `serve`.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const GEN = 'samples/generated', EVAL = 'samples/eval';
const PORT = Number(process.env.LAB_PORT ?? 5199);
const [cmd, ...rest] = process.argv.slice(2);
const flag = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
const positional = rest.filter((a, i) => !a.startsWith('--') && !rest[i - 1]?.startsWith('--'));

// 90 cases: language × length × photo quality, payments alternating. Seeds are fixed, so the set never changes.
function cases() {
  const sizes = { short: [1, 3], medium: [4, 8], long: [10, 18] };
  const out = [];
  let seed = 1000;
  for (const [lang, perCell] of [['bg', 7], ['en', 3]])
    for (const [size, [lo, hi]] of Object.entries(sizes))
      for (const quality of ['good', 'fair', 'bad'])
        for (let n = 0; n < perCell; n++) {
          seed += 7919;
          const items = Math.min(lo + (seed % (hi - lo + 1)), lang === 'en' ? 9 : 24);
          const payment = n % 2 ? 'card' : 'cash';
          out.push({ id: `${lang}-${size}-${quality}-${n}`, lang, size, quality, items, payment, seed });
        }
  return out;
}

// Dev server with one extra endpoint: POST /lab/save?file=NAME writes the body to samples/eval/NAME.
const saver = {
  name: 'lab-save',
  configureServer(server) {
    server.middlewares.use('/lab/save', (req, res) => {
      const name = new URL(req.url, 'http://x').searchParams.get('file').replace(/[^\w.-]/g, '');
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        mkdirSync(EVAL, { recursive: true });
        writeFileSync(`${EVAL}/${name}`, body);
        res.end('ok');
      });
    });
  },
};
const startServer = async () => {
  const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error', plugins: [saver] });
  await server.listen();
  return server;
};

async function withLab(fn, { profile } = {}) {
  const server = await startServer();
  const features = 'OptimizationGuideOnDeviceModel:BypassPerfRequirement/true,PromptAPIForGeminiNano,PromptAPIForGeminiNanoMultimodalInput';
  const args = [`--enable-features=${features}`];
  const context = profile
    ? await chromium.launchPersistentContext(profile, { executablePath: '/usr/bin/google-chrome', headless: true, args })
    : await (await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args })).newContext();
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && console.error('  [page]', m.text().slice(0, 300)));
  await page.goto(`http://localhost:${PORT}/tools/lab.html`);
  await page.waitForFunction(() => document.title === 'lab ready');
  try {
    return await fn(page);
  } finally {
    await context.close();
    await server.close();
  }
}

// --- Scoring
const norm = (s) => String(s ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
const eq = (a, b) => Math.abs((a ?? NaN) - b) < 0.005;
function score(truth, got) {
  const items = got.items ?? [];
  const sameCount = items.length === truth.items.length;
  // Items compare as a set: the same products read in a different order are still right.
  const sig = (it) => [it.qty, it.unitPrice, it.price].map((x) => Number(x ?? NaN).toFixed(3)).join('|');
  const itemsOk = sameCount && items.map(sig).sort().join() === truth.items.map(sig).sort().join();
  return {
    storeName: norm(got.storeName) === norm(truth.storeName),
    eik: norm(got.eik) === norm(truth.eik),
    date: got.date === truth.date,
    total: eq(got.total, truth.total),
    vat: eq(got.vat, truth.vat),
    paymentMethod: got.paymentMethod === truth.paymentMethod,
    itemCount: sameCount,
    items: itemsOk,
    itemNames: sameCount && truth.items.every((t, i) => norm(items[i].name) === norm(t.name)),
  };
}
const KEY_FIELDS = ['eik', 'date', 'total', 'vat'];

function summarize(results) {
  results = results.map((r) => ({ ...r, score: r.receipt ? score(r.truth, r.receipt) : null, issues: r.issues ?? {} }));
  const fields = ['storeName', 'eik', 'date', 'total', 'vat', 'paymentMethod', 'itemCount', 'items', 'itemNames'];
  const groups = { all: () => true };
  for (const k of ['lang', 'size', 'quality']) for (const v of new Set(results.map((r) => r[k]))) groups[`${k}=${v}`] = (r) => r[k] === v;
  const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : '-');
  const rows = [['group', 'n', 'err', ...fields, 'passChecks', 'falseAccept', 'avg s']];
  for (const [name, f] of Object.entries(groups)) {
    const rs = results.filter(f);
    const ok = rs.filter((r) => r.score);
    const passed = ok.filter((r) => !Object.keys(r.issues).length);
    rows.push([
      name, rs.length, rs.length - ok.length,
      ...fields.map((k) => pct(ok.filter((r) => r.score[k]).length, ok.length)),
      pct(passed.length, ok.length),
      // Passed every check but a key field is wrong: the dangerous case for the verified-hybrid design.
      pct(passed.filter((r) => KEY_FIELDS.some((k) => !r.score[k])).length, passed.length),
      (rs.reduce((a, r) => a + r.ms, 0) / rs.length / 1000).toFixed(1),
    ]);
  }
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
  return rows.map((r) => r.map((c, i) => String(c).padEnd(w[i])).join('  ')).join('\n');
}

// --- Commands
if (cmd === 'generate') {
  mkdirSync(GEN, { recursive: true });
  const list = cases();
  await withLab(async (page) => {
    for (const c of list) {
      const { jpeg, truth, width, height } = await page.evaluate((spec) => window.makeCase(spec), c);
      writeFileSync(`${GEN}/${c.id}.jpg`, Buffer.from(jpeg, 'base64'));
      Object.assign(c, { truth, width, height });
    }
  });
  writeFileSync(`${GEN}/cases.json`, JSON.stringify(list, null, 2));
  console.log(`${list.length} cases in ${GEN}/`);
} else if (cmd === 'run') {
  const mode = positional[0];
  const filter = positional[1] ? new RegExp(positional[1]) : null;
  const limit = Number(flag('--limit') ?? Infinity);
  const list = JSON.parse(readFileSync(`${GEN}/cases.json`, 'utf8')).filter((c) => !filter || filter.test(c.id)).slice(0, limit);
  mkdirSync(EVAL, { recursive: true });
  const file = `${EVAL}/${mode}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.json`;
  const results = [];
  await withLab(
    async (page) => {
      if (mode === 'device') console.log('on-device availability:', await page.evaluate(() => window.availability()));
      for (const c of list) {
        const jpeg = readFileSync(`${GEN}/${c.id}.jpg`).toString('base64');
        let res;
        for (let attempt = 0; attempt < 4; attempt++) {
          res = await page.evaluate(([m, j]) => window.runCase(m, j), [mode, jpeg]);
          if (!/429|quota|RESOURCE_EXHAUSTED/i.test(res.error ?? '')) break;
          console.log('  rate limited, waiting 30 s');
          await new Promise((r) => setTimeout(r, 30_000));
        }
        const { truth, ...meta } = c;
        const r = { ...meta, ...res, truth, score: res.receipt ? score(truth, res.receipt) : null, issues: res.issues ?? {} };
        results.push(r);
        const bad = r.score ? Object.entries(r.score).filter(([, v]) => !v).map(([k]) => k) : ['ERROR ' + res.error?.slice(0, 120)];
        console.log(`${c.id.padEnd(18)} ${(res.ms / 1000).toFixed(1).padStart(5)} s  ${res.correction ? `[${res.correction}] ` : ''}${bad.join(', ') || 'all fields right'}`);
        writeFileSync(file, JSON.stringify(results, null, 2));
      }
    },
    { profile: flag('--profile') },
  );
  console.log(`\n${summarize(results)}\n\nSaved ${file}`);
} else if (cmd === 'serve') {
  await startServer();
  console.log(`Open http://localhost:${PORT}/tools/lab.html in Chrome (with Gemini Nano). Ctrl+C to stop.`);
} else if (cmd === 'report') {
  console.log(summarize(positional.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')))));
} else {
  console.log('usage: node tools/lab.mjs generate | run cloud [filter] [--limit N] | serve | report FILE');
}
