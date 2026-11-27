import type { GenerativeModel } from 'firebase/ai';

export const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    storeName: { type: 'string' },
    eik: { type: 'string' },
    date: { type: 'string' },
    total: { type: 'number' },
    vat: { type: 'number' },
    paymentMethod: { type: 'string', enum: ['cash', 'card', 'unknown'] },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, qty: { type: 'number' }, price: { type: 'number' } },
        required: ['name', 'qty', 'price'],
        additionalProperties: false,
      },
    },
  },
  required: ['storeName', 'eik', 'date', 'total', 'vat', 'paymentMethod', 'items'],
  additionalProperties: false,
};

// On-device reads only the header: it is what the VAT return needs, and writing out every line item
// (Cyrillic, token-heavy) was most of the ~44 s on CPU. Line items come from the cloud.
const { items: _items, ...headerProperties } = RECEIPT_SCHEMA.properties;
export const HEADER_SCHEMA = {
  ...RECEIPT_SCHEMA,
  properties: headerProperties,
  required: RECEIPT_SCHEMA.required.filter((k) => k !== 'items'),
};

const FIELDS = `- storeName: merchant name at the top.
- eik: the 9- or 13-digit number after "ЕИК" or "БУЛСТАТ"; empty string if absent.
- date: YYYY-MM-DD.
- total: amount after "ОБЩА СУМА" / "СУМА" / "ВСИЧКО". Never the amount paid ("В БРОЙ", "КАРТА") or the change ("РЕСТО").
- vat: total ДДС amount (sum all ДДС groups); 0 if not shown.
- All amounts are EUR. If a receipt shows both EUR and BGN, use the EUR amounts.
- paymentMethod: "cash" for "В БРОЙ", "card" for "КАРТА"/"ДЕБИТНА"/"КРЕДИТНА", else "unknown".`;

export const PROMPT = `Extract data from this Bulgarian fiscal receipt. Copy text exactly as printed (Cyrillic).
${FIELDS}
- items: each product line: name, qty (default 1), price = the line's total amount (qty × unit price) printed at the right.
Use dot as decimal separator. Output JSON only.`;

const devicePrompt = (parts: number) => `Extract data from this Bulgarian fiscal receipt${
  parts > 1 ? `, photographed in ${parts} parts from top to bottom (neighbouring parts overlap slightly)` : ''
}. Copy text exactly as printed (Cyrillic).
${FIELDS}
Use dot as decimal separator. Output JSON only.`;

function jpeg(bitmap: ImageBitmap, sy: number, sh: number, maxSide: number, filter = 'none') {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.filter = filter;
  ctx.drawImage(bitmap, 0, sy, bitmap.width, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

// Downscale and re-encode as JPEG: on-device accepts only JPEG/PNG and has a ~9k token budget.
export async function toJpegBase64(file: Blob, maxSide = 1500): Promise<string> {
  const bitmap = await createImageBitmap(file);
  return jpeg(bitmap, 0, bitmap.height, maxSide);
}

// The on-device vision encoder squeezes each image into a small square, which makes a tall receipt unreadable.
// Cut it into near-square tiles (slight overlap so no line is split) and boost contrast for faded thermal print.
export async function toDeviceTiles(file: Blob): Promise<string[]> {
  const bitmap = await createImageBitmap(file);
  const n = Math.min(4, Math.max(1, Math.ceil(bitmap.height / bitmap.width - 0.2)));
  const overlap = n > 1 ? bitmap.width * 0.1 : 0;
  const step = (bitmap.height - overlap) / n;
  return Array.from({ length: n }, (_, i) =>
    jpeg(bitmap, i * step, step + overlap, 1024, 'grayscale(1) contrast(1.4)'),
  );
}

export interface Item { name: string; qty: number; price: number }
export interface Receipt {
  storeName: string;
  eik: string;
  date: string;
  total: number;
  vat: number;
  paymentMethod: 'cash' | 'card' | 'unknown';
  items: Item[];
}
export interface Extraction {
  receipt: Receipt;
  source: 'on_device' | 'in_cloud';
  retriedInCloud?: boolean;
  seconds?: number;
}

// Models often return the date as printed (DD.MM.YYYY); normalise to YYYY-MM-DD.
export function normalizeDate(d: string) {
  const m = d.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : d;
}

/** `onDevice`: the request will run on-device, so send header-only prompt and tiles (the schema is set per mode in firebase.ts). */
export async function extract(model: GenerativeModel, file: Blob, onDevice: boolean): Promise<Extraction> {
  const images = onDevice ? await toDeviceTiles(file) : [await toJpegBase64(file)];
  const result = await model.generateContent([
    onDevice ? devicePrompt(images.length) : PROMPT,
    ...images.map((data) => ({ type: 'inlineData' as const, inlineData: { data, mimeType: 'image/jpeg' } })),
  ]);
  const receipt: Receipt = JSON.parse(result.response.text());
  return {
    receipt: { ...receipt, items: receipt.items ?? [], date: normalizeDate(receipt.date) },
    source: result.response.inferenceSource ?? 'in_cloud',
  };
}
