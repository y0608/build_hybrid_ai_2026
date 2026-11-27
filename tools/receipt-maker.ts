// Draws fictional thermal receipts (58 mm paper = 384 dots, 32 columns) for testing and the demo video.
type Lang = 'bg' | 'en';
type Line = { name: string; qty: number; unit: number };

const COLS = 32;
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const shuffle = <T>(xs: T[]) => [...xs].sort(() => Math.random() - 0.5);
const money = (n: number) => n.toFixed(2);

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

const PRESETS: Record<string, { lang: Lang; count: [number, number] }> = {
  'bg-short': { lang: 'bg', count: [2, 4] },
  'bg-long': { lang: 'bg', count: [16, 22] },
  'en-short': { lang: 'en', count: [2, 4] },
};

// Bulgarian EIK: 8 random digits + checksum (weights 1..8, then 3..10 if the remainder is 10).
function randomEik() {
  const d = Array.from({ length: 8 }, (_, i) => (i === 0 ? 1 + Math.floor(Math.random() * 9) : Math.floor(Math.random() * 10)));
  let s = d.reduce((a, x, i) => a + x * (i + 1), 0) % 11;
  if (s === 10) s = d.reduce((a, x, i) => a + x * (i + 3), 0) % 11 % 10;
  return d.join('') + s;
}

const center = (t: string) => ' '.repeat(Math.max(0, Math.floor((COLS - t.length) / 2))) + t;
const lr = (l: string, r: string) => l + ' '.repeat(Math.max(1, COLS - l.length - r.length)) + r;
const rule = '-'.repeat(COLS);

let preset = 'bg-short';

function generate() {
  const { lang, count } = PRESETS[preset];
  const store = pick(STORES[lang]);
  const n = count[0] + Math.floor(Math.random() * (count[1] - count[0] + 1));
  const lines: Line[] = shuffle(ITEMS[lang]).slice(0, n).map(([name, unit]) => ({
    name,
    unit,
    qty: Math.random() < 0.25 ? 2 + Math.floor(Math.random() * 3) : 1,
  }));
  const payment = (document.querySelector<HTMLInputElement>('input[name=pay]:checked')!.value) as 'cash' | 'card';
  const date = new Date(2026, 10, 1 + Math.floor(Math.random() * 27), 8 + Math.floor(Math.random() * 12), Math.floor(Math.random() * 60));
  const eik = randomEik();

  const lineTotal = (l: Line) => Math.round(l.qty * l.unit * 100) / 100;
  const total = Math.round(lines.reduce((a, l) => a + lineTotal(l), 0) * 100) / 100;
  const vat = Math.round((total / 6) * 100) / 100; // 20% VAT included in the gross price
  const paid = payment === 'cash' ? Math.ceil(total / 5) * 5 : total;
  const pad = (x: number) => String(x).padStart(2, '0');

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
    text.push(lr(`№${String(Math.floor(Math.random() * 99999)).padStart(7, '0')}`, `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`));
    text.push(center('ФИСКАЛЕН БОН'), center(`DT${100000 + Math.floor(Math.random() * 899999)}  02${100000 + Math.floor(Math.random() * 899999)}`));
  } else {
    text.push(center(store.name), center(store.address), center(`VAT NO: GB${eik}`), '');
    for (const l of lines) {
      if (l.qty > 1) text.push(l.name, lr(`  ${l.qty} @ ${money(l.unit)}`, money(lineTotal(l))));
      else text.push(lr(l.name, money(lineTotal(l))));
    }
    text.push(rule, lr('TOTAL', `EUR ${money(total)}`), lr(payment === 'cash' ? 'CASH' : 'CARD', `EUR ${money(paid)}`));
    if (payment === 'cash') text.push(lr('CHANGE', `EUR ${money(paid - total)}`));
    text.push(lr('VAT 20% INCLUDED', money(vat)), rule, center(`${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`), center('THANK YOU'));
  }

  draw(text);
  document.querySelector('#truth')!.textContent = JSON.stringify(
    {
      storeName: store.name,
      eik: lang === 'bg' ? eik : '',
      date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      total,
      vat,
      paymentMethod: payment,
      items: lines.map((l) => ({ name: l.name, qty: l.qty, price: lineTotal(l) })),
    },
    null,
    2,
  );
}

const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
let lastText: string[] = [];

// Surfaces a receipt might be photographed on.
const SURFACES = [
  { name: 'wood', color: '#6b5a48', grain: '#5a4a3a' },
  { name: 'dark desk', color: '#2f3437' },
  { name: 'concrete', color: '#a9a49b' },
  { name: 'blue cloth', color: '#8fa3b4' },
  { name: 'green mat', color: '#3d5a40' },
  { name: 'white table', color: '#e4e2dc' },
];

function draw(text: string[]) {
  lastText = text;
  const S = 2; // render at 2x for a sharper photo
  const lineH = 26, margin = 24, paperW = 384;
  const paperH = margin * 2 + text.length * lineH;
  const photo = document.querySelector<HTMLInputElement>('#photo')!.checked;
  const bg = photo ? 60 + Math.random() * 120 : 0;
  const W = paperW + bg * 2, H = paperH + bg * 2;

  canvas.width = W * S;
  canvas.height = H * S;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(S, S);
  if (photo) {
    const surface = pick(SURFACES);
    ctx.fillStyle = surface.color;
    ctx.fillRect(0, 0, W, H);
    if (surface.grain) {
      ctx.strokeStyle = surface.grain;
      for (let y = 0; y < H; y += 6 + Math.random() * 10) {
        ctx.lineWidth = 1 + Math.random() * 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(W / 3, y + Math.random() * 8, (2 * W) / 3, y - Math.random() * 8, W, y);
        ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(W / 2 + (Math.random() - 0.5) * bg * 0.6, H / 2 + (Math.random() - 0.5) * bg * 0.6);
    ctx.rotate((Math.random() - 0.5) * 0.12);
    ctx.translate(-paperW / 2, -paperH / 2);
    ctx.shadowColor = '#0007';
    ctx.shadowBlur = 10 + Math.random() * 15;
    ctx.shadowOffsetX = (Math.random() - 0.5) * 12;
    ctx.shadowOffsetY = 4 + Math.random() * 8;
  }
  ctx.fillStyle = '#fbfaf5';
  ctx.fillRect(0, 0, paperW, paperH);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#2a2a2a';
  ctx.font = '19px "DejaVu Sans Mono", "Courier New", monospace';
  ctx.textBaseline = 'top';
  text.forEach((t, i) => ctx.fillText(t, margin / 2, margin + i * lineH, paperW - margin));

  if (photo) {
    ctx.restore();
    // Uneven lighting from a random point, then sensor noise.
    const light = ctx.createRadialGradient(Math.random() * W, Math.random() * H, 0, W / 2, H / 2, Math.max(W, H));
    light.addColorStop(0, 'rgba(255,250,235,0.18)');
    light.addColorStop(1, 'rgba(0,0,0,0.30)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, W, H);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 18;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
  }
}

document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => {
  b.onclick = () => {
    preset = b.dataset.preset!;
    generate();
  };
});
document.querySelector<HTMLButtonElement>('#again')!.onclick = generate;
document.querySelector<HTMLButtonElement>('#bg')!.onclick = () => draw(lastText);
document.querySelector<HTMLInputElement>('#photo')!.onchange = () => draw(lastText);
document.querySelector<HTMLButtonElement>('#download')!.onclick = () => {
  const a = document.createElement('a');
  a.download = `receipt-${preset}-${Date.now()}.jpg`;
  a.href = canvas.toDataURL('image/jpeg', 0.9);
  a.click();
};
generate();
