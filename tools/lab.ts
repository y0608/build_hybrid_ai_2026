// Reader test lab, driven by tools/lab.mjs through a headless browser (or by hand from the DevTools console).
// makeCase: draws a fictional receipt photo with its ground truth. runCase: reads a photo with the app's own extract code.
import { extract } from '../src/extract';
import { cloudModel, cloudRateModel, deviceModel, deviceRateModel } from '../src/firebase';
import { validate } from '../src/validate';
import { drawPaper, mulberry32, photograph, PHOTO_PRESETS, receipt, type Lang, type Payment, type Settings } from './receipt-core';

export interface CaseSpec { lang: Lang; items: number; payment: Payment; quality: 'good' | 'fair' | 'bad'; seed: number }

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve((fr.result as string).split(',')[1]);
    fr.readAsDataURL(blob);
  });

async function makeCase(spec: CaseSpec) {
  const r = mulberry32(spec.seed);
  const { text, truth } = receipt(spec.lang, spec.items, spec.payment, r, 0.4);
  const s = { ...PHOTO_PRESETS[spec.quality], items: spec.items } as Settings;
  const { canvas } = photograph(drawPaper(text, s.fade), s, spec.seed);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', s.quality / 100));
  return { jpeg: await toBase64(blob), truth, width: canvas.width, height: canvas.height };
}

// device: strips half as tall as wide (the app's default); device1: one image; thin: strips a third as tall as wide;
// rate / cloudrate: also read the VAT rate, so a misread VAT can be recomputed from a confirmed total.
type Mode = 'cloud' | 'device' | 'device1' | 'thin' | 'rate' | 'cloudrate';
async function runCase(mode: Mode, jpeg: string) {
  const blob = await (await fetch(`data:image/jpeg;base64,${jpeg}`)).blob();
  const started = performance.now();
  const model = { cloud: cloudModel, cloudrate: cloudRateModel, rate: deviceRateModel }[mode as string] ?? deviceModel;
  const rate = mode === 'rate' || mode === 'cloudrate';
  try {
    const e = await extract(model, blob, mode !== 'cloud' && mode !== 'cloudrate' && mode !== 'device1', mode === 'thin' ? 1 / 3 : undefined, rate);
    const final = e.receipt;
    return {
      ms: Math.round(performance.now() - started),
      source: e.source,
      correction: e.correction ?? '',
      cash: e.cash,
      receipt: final,
      issues: validate(final),
    };
  } catch (err) {
    return { ms: Math.round(performance.now() - started), error: String(err) };
  }
}

const availability = () =>
  'LanguageModel' in self
    ? (self as any).LanguageModel.availability({ expectedInputs: [{ type: 'image' }, { type: 'text', languages: ['en'] }] })
    : 'no LanguageModel API';

Object.assign(window, { makeCase, runCase, availability });

// --- Manual runs in your own Chrome (on-device needs Gemini Nano, which headless Chrome can't run).
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const log = (line: string) => ($('#log').textContent = line + '\n' + $('#log').textContent);
$('#avail').textContent = await availability();
$<HTMLButtonElement>('#run').onclick = async () => {
  const mode = $<HTMLSelectElement>('#mode').value as Mode;
  const filter = new RegExp($<HTMLInputElement>('#filter').value || '.');
  const all = await (await fetch('/samples/generated/cases.json')).json();
  const list = all.filter((c: { id: string }) => filter.test(c.id));
  const file = `${mode}-${new Date().toISOString().slice(0, 16).replace(/[:T-]/g, '')}.json`;
  const results: unknown[] = [];
  $<HTMLButtonElement>('#run').disabled = true;
  for (const [i, c] of list.entries()) {
    $('#progress').textContent = `${i + 1} / ${list.length}: ${c.id}`;
    const blob = await (await fetch(`/samples/generated/${c.id}.jpg`)).blob();
    const res = await runCase(mode, await toBase64(blob));
    results.push({ ...c, ...res });
    const got = res.receipt && res.issues ? `total ${res.receipt.total} (truth ${c.truth.total}), ${res.receipt.items.length}/${c.truth.items.length} items, checks ${Object.keys(res.issues).length ? 'FAIL' : 'pass'}` : res.error;
    log(`${c.id}  ${(res.ms / 1000).toFixed(1)} s  ${got}`);
    await fetch(`/lab/save?file=${file}`, { method: 'POST', body: JSON.stringify(results, null, 2) });
  }
  $('#progress').textContent = `Done: ${list.length} cases saved to samples/eval/${file}`;
  $<HTMLButtonElement>('#run').disabled = false;
};
document.title = 'lab ready';
