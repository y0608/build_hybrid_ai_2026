// Draws fictional thermal receipts (58 mm paper = 384 dots, 32 columns) and fakes a phone photo of them.
type Lang = 'bg' | 'en';
type Line = { name: string; qty: number; unit: number };
type Surface = { name: string; color: string; grain?: string };

const COLS = 32, LINE_H = 26, MARGIN = 24, PAPER_W = 384, PAPER_S = 2;
const PAPER_COLOR = '#fbfaf5';
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const int = (n: number) => Math.floor(Math.random() * n);
const pick = <T>(xs: T[], r = Math.random) => xs[Math.floor(r() * xs.length)];
const money = (n: number) => n.toFixed(2);
const pad = (x: number) => String(x).padStart(2, '0');
const round2 = (n: number) => Math.round(n * 100) / 100;

// Small seeded PRNG so the photo stays put while sliders move.
const mulberry32 = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const STORES: Record<Lang, { name: string; address: string }[]> = {
  bg: [
    { name: 'БАКАЛИЯ ЛИПА ЕООД', address: 'ГР. СОФИЯ, УЛ. ЛИПА 12' },
    { name: 'МАГАЗИН ПРИМЕР ЕООД', address: 'ГР. ПЛОВДИВ, УЛ. ЯВОР 7' },
    { name: 'ПЕКАРНА ЗОРНИЦА ООД', address: 'ГР. ВАРНА, БУЛ. МОРСКИ 3' },
    { name: 'ПЛОД И ЗЕЛЕНЧУК ДЪБ ЕТ', address: 'ГР. БУРГАС, УЛ. ДЪБ 21' },
  ],
  en: [
    { name: 'LINDEN CORNER SHOP LTD', address: '12 LINDEN ST, BRISTOL' },
    { name: 'SAMPLE GROCERS LTD', address: '7 OAK ROAD, LEEDS' },
  ],
};

const ITEMS: Record<Lang, [string, number][]> = {
  bg: [
    ['ХЛЯБ БЯЛ 500Г', 1.25], ['КИСЕЛО МЛЯКО 2% 400Г', 0.89], ['СИРЕНЕ КРАВЕ 400Г', 4.6],
    ['ДОМАТИ КГ', 2.4], ['БАНАНИ КГ', 1.65], ['ЯЙЦА 10БР', 2.99], ['ВОДА МИНЕРАЛНА 1.5Л', 0.69],
    ['КАФЕ МЛЯНО 250Г', 3.85], ['ОЛИО СЛЪНЧОГЛЕДОВО 1Л', 1.95], ['ОРИЗ 1КГ', 1.79],
    ['ШОКОЛАД МЛЕЧЕН 100Г', 1.39], ['СПАГЕТИ 500Г', 1.09], ['ЯБЪЛКИ КГ', 1.49], ['КАРТОФИ КГ', 0.99],
    ['ЛУК КГ', 0.85], ['КАШКАВАЛ 300Г', 4.25], ['МАСЛО 125Г', 2.15], ['ЧАЙ МЕНТА 20БР', 1.19],
    ['ЗАХАР 1КГ', 1.29], ['БРАШНО 1КГ', 1.15], ['ПРЯСНО МЛЯКО 1Л', 1.55], ['ЛУТЕНИЦА 260Г', 1.89],
    ['САЛФЕТКИ 100БР', 0.95], ['ТОРБИЧКА', 0.1],
  ],
  en: [
    ['WHITE BREAD 800G', 1.35], ['SEMI SKIMMED MILK 2L', 1.65], ['CHEDDAR 400G', 3.5],
    ['BANANAS LOOSE', 0.98], ['FREE RANGE EGGS 6', 1.89], ['STILL WATER 1.5L', 0.65],
    ['GROUND COFFEE 227G', 3.2], ['PASTA 500G', 0.95], ['APPLES 6PK', 1.6],
  ],
};

// Surfaces a receipt might be photographed on.
const SURFACES: Surface[] = [
  { name: 'Wood', color: '#6b5a48', grain: '#5a4a3a' },
  { name: 'Dark desk', color: '#2f3437' },
  { name: 'Concrete', color: '#a9a49b' },
  { name: 'Blue cloth', color: '#8fa3b4' },
  { name: 'Green mat', color: '#3d5a40' },
  { name: 'White table', color: '#e4e2dc' },
];

const SLIDERS = ['items', 'blur', 'motion', 'noise', 'light', 'tilt', 'skew', 'fade', 'res', 'quality'] as const;
type Settings = Record<(typeof SLIDERS)[number], number> & { surface: string };

const PHOTO_PRESETS: Record<string, Partial<Settings>> = {
  scan: { surface: 'none', blur: 0, motion: 0, noise: 0, light: 0, tilt: 0, skew: 0, fade: 0, res: 100, quality: 92 },
  good: { surface: 'random', blur: 0.3, motion: 0, noise: 10, light: 35, tilt: 3, skew: 0, fade: 10, res: 100, quality: 85 },
  bad: { surface: 'random', blur: 1.6, motion: 6, noise: 35, light: 80, tilt: -9, skew: 0.08, fade: 45, res: 50, quality: 30 },
};

// Bulgarian EIK: 8 random digits + checksum (weights 1..8, then 3..10 if the remainder is 10).
function randomEik() {
  const d = Array.from({ length: 8 }, (_, i) => (i === 0 ? 1 + int(9) : int(10)));
  let s = d.reduce((a, x, i) => a + x * (i + 1), 0) % 11;
  if (s === 10) s = (d.reduce((a, x, i) => a + x * (i + 3), 0) % 11) % 10;
  return d.join('') + s;
}

function sample<T>(xs: T[], n: number) {
  const a = [...xs];
  for (let i = 0; i < n; i++) {
    const j = i + int(a.length - i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

const center = (t: string) => ' '.repeat(Math.max(0, Math.floor((COLS - t.length) / 2))) + t;
const lr = (l: string, r: string) => l + ' '.repeat(Math.max(1, COLS - l.length - r.length)) + r;
const rule = '-'.repeat(COLS);

function receipt(lang: Lang, count: number, payment: 'cash' | 'card') {
  const store = pick(STORES[lang]);
  const lines: Line[] = sample(ITEMS[lang], Math.min(count, ITEMS[lang].length)).map(([name, unit]) => ({
    name,
    unit,
    qty: Math.random() < 0.25 ? 2 + int(3) : 1,
  }));
  const date = new Date(2026, 10, 1 + int(27), 8 + int(12), int(60));
  const eik = randomEik();
  const lineTotal = (l: Line) => round2(l.qty * l.unit);
  const total = round2(lines.reduce((a, l) => a + lineTotal(l), 0));
  const vat = round2(total / 6); // 20% VAT included in the gross price
  const paid = payment === 'cash' ? Math.ceil(total / 5) * 5 : total;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;

  const text: string[] = [];
  if (lang === 'bg') {
    text.push(center(store.name), center(store.address), center(`ЕИК: ${eik}`), center(`ЗДДС №: BG${eik}`), '', '#0001 ОПЕРАТОР 1');
    for (const l of lines) {
      text.push(l.name);
      if (l.qty > 1) text.push(`  ${l.qty.toFixed(3)} x ${money(l.unit)}`);
      text.push(lr('', `${money(lineTotal(l))} Б`));
    }
    text.push(rule, lr('МЕЖДИННА СУМА', money(total)), lr('ДДС Б = 20.00%', money(vat)), lr('ОБЩА СУМА', `${money(total)} EUR`));
    if (payment === 'cash') text.push(lr('В БРОЙ', `${money(paid)} EUR`), lr('РЕСТО', `${money(paid - total)} EUR`));
    else text.push(lr('КАРТА', `${money(total)} EUR`));
    text.push(rule, center(`${lines.length} АРТИКУЛА`));
    text.push(lr(`№${String(int(99999)).padStart(7, '0')}`, `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${time}`));
    text.push(center('ФИСКАЛЕН БОН'), center(`DT${100000 + int(899999)}  02${100000 + int(899999)}`));
  } else {
    text.push(center(store.name), center(store.address), center(`VAT NO: GB${eik}`), '');
    for (const l of lines) {
      if (l.qty > 1) text.push(l.name, lr(`  ${l.qty} @ ${money(l.unit)}`, money(lineTotal(l))));
      else text.push(lr(l.name, money(lineTotal(l))));
    }
    text.push(rule, lr('TOTAL', `EUR ${money(total)}`), lr(payment === 'cash' ? 'CASH' : 'CARD', `EUR ${money(paid)}`));
    if (payment === 'cash') text.push(lr('CHANGE', `EUR ${money(paid - total)}`));
    text.push(lr('VAT 20% INCLUDED', money(vat)), rule, center(`${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${time}`), center('THANK YOU'));
  }

  const truth = {
    storeName: store.name,
    eik: lang === 'bg' ? eik : '',
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    total,
    vat,
    paymentMethod: payment,
    items: lines.map((l) => ({ name: l.name, qty: l.qty, price: lineTotal(l) })),
  };
  return { text, truth };
}

const settings = (): Settings => {
  const s = { surface: $<HTMLSelectElement>('#surface').value } as Settings;
  for (const id of SLIDERS) s[id] = $<HTMLInputElement>(`#${id}`).valueAsNumber;
  return s;
};

// --- Rendering: paper (cached) → scene (surface, tilt, light) → optics (blur) → sensor (noise) → JPEG.
const paper = document.createElement('canvas');
const scene = document.createElement('canvas');
const out = document.createElement('canvas');
let text: string[] = [];
let seed = int(2 ** 31);
let blob: Blob | null = null;

function drawPaper(fade: number) {
  paper.width = PAPER_W * PAPER_S;
  paper.height = (MARGIN * 2 + text.length * LINE_H) * PAPER_S;
  const ctx = paper.getContext('2d')!;
  ctx.scale(PAPER_S, PAPER_S);
  ctx.fillStyle = PAPER_COLOR;
  ctx.fillRect(0, 0, PAPER_W, paper.height);
  // Thermal ink fades unevenly: lighter towards the middle of the roll.
  const ink = (f: number) => `hsl(30 4% ${16 + f * 0.62}%)`;
  const g = ctx.createLinearGradient(0, 0, 0, paper.height / PAPER_S);
  g.addColorStop(0, ink(fade * 0.7));
  g.addColorStop(0.55, ink(fade));
  g.addColorStop(1, ink(fade * 0.8));
  ctx.fillStyle = g;
  ctx.font = '19px "DejaVu Sans Mono", Menlo, Consolas, "Courier New", monospace';
  ctx.textBaseline = 'top';
  text.forEach((t, i) => ctx.fillText(t, MARGIN / 2, MARGIN + i * LINE_H, PAPER_W - MARGIN));
}

// One tile of grey sensor noise, reused as a pattern.
const noiseTile = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = int(256);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
})();

function render() {
  const s = settings();
  const r = mulberry32(seed);
  const scale = (s.res / 100) * PAPER_S;
  const pw = PAPER_W, ph = paper.height / PAPER_S;
  const surface = s.surface === 'none' ? null : s.surface === 'random' ? pick(SURFACES, r) : SURFACES[+s.surface];
  const bg = surface ? 60 + r() * 120 : 0;
  const W = pw + bg * 2, H = ph + bg * 2;

  scene.width = out.width = Math.round(W * scale);
  scene.height = out.height = Math.round(H * scale);
  const ctx = scene.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (surface) {
    ctx.fillStyle = surface.color;
    ctx.fillRect(0, 0, W, H);
    if (surface.grain) {
      ctx.strokeStyle = surface.grain;
      for (let y = 0; y < H; y += 6 + r() * 10) {
        ctx.lineWidth = 1 + r() * 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(W / 3, y + r() * 8, (2 * W) / 3, y - r() * 8, W, y);
        ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(W / 2 + (r() - 0.5) * bg * 0.6, H / 2 + (r() - 0.5) * bg * 0.6);
    ctx.rotate((s.tilt * Math.PI) / 180);
    ctx.transform(1, 0, s.skew, 1, 0, 0);
    ctx.translate(-pw / 2, -ph / 2);
    ctx.shadowColor = '#0007';
    ctx.shadowBlur = (10 + r() * 15) * scale;
    ctx.shadowOffsetX = (r() - 0.5) * 12 * scale;
    ctx.shadowOffsetY = (4 + r() * 8) * scale;
    ctx.drawImage(paper, 0, 0, pw, ph);
    ctx.restore();
  } else {
    ctx.drawImage(paper, 0, 0, pw, ph);
  }
  if (s.light > 0) {
    // Uneven lighting from a random point.
    const k = s.light / 100;
    const light = ctx.createRadialGradient(r() * W, r() * H, 0, W / 2, H / 2, Math.max(W, H));
    light.addColorStop(0, `rgba(255,250,235,${0.25 * k})`);
    light.addColorStop(1, `rgba(0,0,0,${0.45 * k})`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, W, H);
  }

  // Optics: defocus blur plus camera shake (average of shifted copies).
  const o = out.getContext('2d')!;
  o.fillStyle = surface?.color ?? PAPER_COLOR;
  o.fillRect(0, 0, out.width, out.height);
  o.filter = s.blur > 0 ? `blur(${s.blur * scale}px)` : 'none';
  const steps = s.motion > 0 ? 12 : 1;
  const angle = r() * Math.PI;
  for (let i = 0; i < steps; i++) {
    const d = steps > 1 ? (i / (steps - 1) - 0.5) * s.motion * scale : 0;
    o.globalAlpha = 1 / (i + 1);
    o.drawImage(scene, d * Math.cos(angle), d * Math.sin(angle));
  }
  o.filter = 'none';

  // Sensor noise.
  if (s.noise > 0) {
    o.globalAlpha = s.noise / 100;
    o.globalCompositeOperation = 'overlay';
    o.fillStyle = o.createPattern(noiseTile, 'repeat')!;
    o.translate(-r() * 256, -r() * 256);
    o.fillRect(0, 0, out.width + 256, out.height + 256);
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-over';
  }
  o.globalAlpha = 1;

  out.toBlob(
    (b) => {
      blob = b!;
      const img = $<HTMLImageElement>('#preview');
      URL.revokeObjectURL(img.src);
      img.src = URL.createObjectURL(blob);
      img.style.width = `${Math.round(W)}px`; // low resolution shows as upscaled, like a zoomed-in bad photo
      $('#stats').textContent = `${out.width} × ${out.height} px · ${Math.round(blob.size / 1024)} KB JPEG`;
    },
    'image/jpeg',
    s.quality / 100,
  );
}

let queued = false;
const schedule = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    render();
  });
};

function showValues() {
  const s = settings();
  for (const id of SLIDERS) {
    const v = s[id];
    $(`#${id}-v`).textContent =
      id === 'res' || id === 'quality' || id === 'light' || id === 'noise' || id === 'fade' ? `${v}%`
      : id === 'tilt' ? `${v}°`
      : id === 'blur' || id === 'motion' ? `${v} px`
      : String(v);
  }
  const plain = s.surface === 'none';
  $<HTMLInputElement>('#tilt').disabled = $<HTMLInputElement>('#skew').disabled = plain;
}

function newReceipt() {
  const lang = $<HTMLSelectElement>('#lang').value as Lang;
  const items = $<HTMLInputElement>('#items');
  items.max = String(ITEMS[lang].length);
  const res = receipt(lang, items.valueAsNumber, $<HTMLSelectElement>('#pay').value as 'cash' | 'card');
  text = res.text;
  $('#truth').textContent = JSON.stringify(res.truth, null, 2);
  showValues();
  drawPaper(settings().fade);
  schedule();
}

function applyPreset(name: string) {
  for (const [k, v] of Object.entries(PHOTO_PRESETS[name])) ($(`#${k}`) as HTMLInputElement).value = String(v);
  seed = int(2 ** 31);
  showValues();
  drawPaper(settings().fade);
  schedule();
}

$<HTMLSelectElement>('#surface').append(...SURFACES.map((x, i) => new Option(x.name, String(i))));
for (const id of ['lang', 'items', 'pay']) $(`#${id}`).oninput = newReceipt;
for (const id of ['blur', 'motion', 'noise', 'light', 'tilt', 'skew', 'res', 'quality', 'surface']) {
  $(`#${id}`).oninput = () => {
    showValues();
    schedule();
  };
}
$('#fade').oninput = () => {
  showValues();
  drawPaper(settings().fade);
  schedule();
};
document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => (b.onclick = () => applyPreset(b.dataset.preset!)));
$('#again').onclick = newReceipt;
$('#scene').onclick = () => {
  seed = int(2 ** 31);
  schedule();
};
$('#download').onclick = () => {
  const a = document.createElement('a');
  a.download = `receipt-${$<HTMLSelectElement>('#lang').value}-${Date.now()}.jpg`;
  a.href = URL.createObjectURL(blob!);
  a.click();
  URL.revokeObjectURL(a.href);
};
$('#copy').onclick = async () => {
  await navigator.clipboard.writeText($('#truth').textContent!);
  $('#copy').textContent = 'Copied';
  setTimeout(() => ($('#copy').textContent = 'Copy'), 1200);
};
newReceipt();
