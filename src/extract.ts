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

export const PROMPT = `Extract data from this Bulgarian fiscal receipt. Copy text exactly as printed (Cyrillic).
- storeName: merchant name at the top.
- eik: the 9- or 13-digit number after "ЕИК" or "БУЛСТАТ"; empty string if absent.
- date: YYYY-MM-DD.
- total: amount after "ОБЩА СУМА" / "СУМА" / "ВСИЧКО". Never the amount paid ("В БРОЙ", "КАРТА") or the change ("РЕСТО").
- vat: total ДДС amount (sum all ДДС groups); 0 if not shown.
- All amounts are EUR. If a receipt shows both EUR and BGN, use the EUR amounts.
- paymentMethod: "cash" for "В БРОЙ", "card" for "КАРТА"/"ДЕБИТНА"/"КРЕДИТНА", else "unknown".
- items: each product line: name, qty (default 1), price = the line's total amount (qty × unit price) printed at the right.
Use dot as decimal separator. Output JSON only.`;

// Downscale and re-encode as JPEG: on-device accepts only JPEG/PNG and has a ~9k token budget.
export async function toJpegBase64(file: Blob, maxSide = 1500): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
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
}

// Models often return the date as printed (DD.MM.YYYY); normalise to YYYY-MM-DD.
export function normalizeDate(d: string) {
  const m = d.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : d;
}

export async function extract(model: GenerativeModel, file: Blob): Promise<Extraction> {
  const data = await toJpegBase64(file);
  const result = await model.generateContent([PROMPT, { type: 'inlineData', inlineData: { data, mimeType: 'image/jpeg' } }]);
  const receipt: Receipt = JSON.parse(result.response.text());
  return { receipt: { ...receipt, date: normalizeDate(receipt.date) }, source: result.response.inferenceSource ?? 'in_cloud' };
}
