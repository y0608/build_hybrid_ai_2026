import type { GenerativeModel } from 'firebase/ai';
import { repairItems, repairVat, totalSupport, voteTotal } from './validate';

export const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    storeName: { type: 'string' },
    eik: { type: 'string' },
    date: { type: 'string' },
    // Read before total on purpose (models fill fields in schema order): small models often take the cash handed over
    // ("В БРОЙ") as the total. Used only to correct the total; not saved.
    cashPaid: { type: 'number' },
    change: { type: 'number' },
    total: { type: 'number' },
    vat: { type: 'number' },
    paymentMethod: { type: 'string', enum: ['cash', 'card', 'unknown'] },
    items: {
      type: 'array',
      items: {
        type: 'object',
        // qty and unitPrice before price, so the quantity line is read before the line total.
        properties: {
          name: { type: 'string' },
          qty: { type: 'number' },
          unitPrice: { type: 'number' },
          price: { type: 'number' },
        },
        required: ['name', 'qty', 'unitPrice', 'price'],
        additionalProperties: false,
      },
    },
  },
  required: ['storeName', 'eik', 'date', 'cashPaid', 'change', 'total', 'vat', 'paymentMethod', 'items'],
  additionalProperties: false,
};

const FIELDS = `- storeName: the merchant name: the first line at the top only, without the address or EIK lines.
- eik: the 9- or 13-digit number after "ЕИК" or "БУЛСТАТ", digits only. Bulgarian receipts always print it near the top;
  the same digits also follow "BG" in "ЗДДС №: BG…". Empty string only on foreign receipts that have neither label
  (never use a foreign VAT number such as "GB…").
- date: YYYY-MM-DD.
- cashPaid: the cash the customer handed over, the amount after "В БРОЙ"; 0 if not paid in cash.
- change: the change given back, the amount after "РЕСТО"; 0 if not shown.
- total: amount after "ОБЩА СУМА" / "СУМА" / "ВСИЧКО". It is what the purchase cost, never the cash handed over ("В БРОЙ") or the change ("РЕСТО").
- vat: total ДДС amount (sum all ДДС groups); 0 if not shown.
- All amounts are EUR. If a receipt shows both EUR and BGN, use the EUR amounts.
- paymentMethod: "cash" for "В БРОЙ", "card" for "КАРТА"/"ДЕБИТНА"/"КРЕДИТНА", else "unknown".`;

// Experiment (lab mode `rate`): also read the VAT rate, read before the VAT amount, so a misread VAT can be recomputed
// from a confirmed total.
export const RATE_SCHEMA = {
  ...RECEIPT_SCHEMA,
  properties: Object.fromEntries(
    Object.entries(RECEIPT_SCHEMA.properties).flatMap(([k, v]) => (k === 'vat' ? [['vatRate', { type: 'number' }], [k, v]] : [[k, v]])),
  ),
  required: [...RECEIPT_SCHEMA.required, 'vatRate'],
};
const RATE_FIELD = `- vatRate: the VAT percentage printed on the ДДС line, e.g. "ДДС Б = 20.00%" → 20; 0 if not shown.\n`;

const prompt = (parts = 1, rate = false) => `Extract data from this Bulgarian fiscal receipt${
  parts > 1 ? `, photographed in ${parts} parts from top to bottom (neighbouring parts overlap slightly: list each line once)` : ''
}. Copy text exactly as printed (Cyrillic), letter by letter.
${rate ? FIELDS.replace('- vat:', `${RATE_FIELD}- vat:`) : FIELDS}
- items: one entry per product. A product is printed on 2 or 3 lines:
    1. the product name;
    2. only when more than one unit was bought: a quantity line "<qty> x <unit price>", e.g. "3.000 x 1.29" (3 pieces at 1.29),
       or "0.750 x 4.20" for weighed goods (0.75 kg at 4.20/kg);
    3. the line total at the right, followed by a VAT group letter, e.g. "3.87 Б".
  For each product: name = the product name; qty = the number before "x" (3.000 → 3, 0.750 → 0.75), or 1 if there is no
  quantity line; unitPrice = the number after "x", or the line total if qty is 1; price = the line total (qty × unitPrice).
  Never list a quantity line or a total line as a separate item, and don't skip products.
Use dot as decimal separator. Output JSON only.`;

export const PROMPT = prompt();

function jpeg(bitmap: ImageBitmap, sy: number, sh: number, maxSide: number, filter = 'none', quality = 0.85) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.filter = filter;
  ctx.drawImage(bitmap, 0, sy, bitmap.width, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality).split(',')[1];
}

// Downscale and re-encode as JPEG: on-device accepts only JPEG/PNG and has a ~9k token budget.
export async function toJpegBase64(file: Blob, maxSide = 1500, quality = 0.85): Promise<string> {
  const bitmap = await createImageBitmap(file);
  return jpeg(bitmap, 0, bitmap.height, maxSide, 'none', quality);
}

// Gemini Nano reads a receipt column by column (all names, then all amounts), so amounts drift off their lines, and its
// vision encoder squeezes tall images. Cut the photo into strips half as tall as wide (a few printed lines each, slight
// overlap so no line is split) and boost contrast for faded thermal print. Measured against near-square tiles on the test
// set: totals 74 → 82 %, line items 44 → 50 %, medium receipts 38 → 18 s.
export async function toDeviceTiles(file: Blob, aspect = 0.5): Promise<string[]> {
  const bitmap = await createImageBitmap(file);
  const n = Math.min(4 / aspect, Math.max(1, Math.ceil(bitmap.height / (bitmap.width * aspect) - 0.2)));
  const overlap = n > 1 ? bitmap.width * 0.1 : 0;
  const step = (bitmap.height - overlap) / n;
  return Array.from({ length: n }, (_, i) =>
    jpeg(bitmap, i * step, step + overlap, 1024, 'grayscale(1) contrast(1.4)'),
  );
}

export interface Item { name: string; qty: number; unitPrice?: number; price: number }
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
  retryReason?: string;
  correction?: string;
  /** What the model read for cash paid and change (not saved; for the test lab). */
  cash?: { paid: number; change: number };
  seconds?: number;
}

// Models often return the date as printed (DD.MM.YYYY); normalise to YYYY-MM-DD.
export function normalizeDate(d: string) {
  const m = d.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : d;
}

const imageParts = (images: string[]) =>
  images.map((data) => ({ type: 'inlineData' as const, inlineData: { data, mimeType: 'image/jpeg' } }));

/** `onDevice`: the request will run on-device, so send tiles instead of one photo. */
/** `rate`: the model was built with RATE_SCHEMA (lab experiment), so also ask for the VAT rate. */
export async function extract(
  model: GenerativeModel,
  file: Blob,
  onDevice: boolean,
  tileAspect?: number,
  rate = false,
): Promise<Extraction> {
  const images = onDevice ? await toDeviceTiles(file, tileAspect) : [await toJpegBase64(file)];
  const result = await model.generateContent([prompt(images.length, rate), ...imageParts(images)]);
  return finish(result.response.text(), result.response.inferenceSource);
}

// Post-processing: repairs for known misreads, then the total vote.
function finish(json: string, inferenceSource?: 'on_device' | 'in_cloud'): Extraction {
  const { cashPaid, change, vatRate, ...receipt }: Receipt & { cashPaid: number; change: number; vatRate?: number } =
    JSON.parse(json);
  let correction: string | undefined;
  // The address line is sometimes run into the name: cut at the city or street ("ГР. СОФИЯ", "УЛ. …", "БУЛ. …").
  receipt.storeName = receipt.storeName.split(/[\s,]+(?:ГР|УЛ|БУЛ|ЕИК)[.:]/i)[0].trim();
  // Sometimes read from "ЗДДС №: BG…" with the country prefix.
  receipt.eik = receipt.eik.replace(/^BG/i, '').replace(/\s/g, '');
  // A dropped quantity line: "3.000 x 2.15 → 6.45" read as 1 × 2.15 = 6.45. The line total ÷ unit price gives the quantity.
  for (const it of receipt.items) {
    const n = it.unitPrice ? it.price / it.unitPrice : 0;
    if (Math.abs(it.qty * (it.unitPrice ?? 0) - it.price) > 0.011 && n >= 1.99 && n <= 50 && Math.abs(n - Math.round(n)) < 0.01)
      it.qty = Math.round(n);
  }
  const vote = voteTotal(receipt, cashPaid, change);
  if (vote) {
    correction = `Total corrected from €${receipt.total.toFixed(2)} to €${vote.total.toFixed(2)}: ${vote.reason} agree`;
    receipt.total = vote.total;
  }
  // Cash only when the cash amounts are consistent with the total (a total misread into cashPaid isn't evidence).
  if (cashPaid > receipt.total + 0.005 || (cashPaid > 0 && Math.abs(cashPaid - change - receipt.total) <= 0.005))
    receipt.paymentMethod = 'cash';
  const trusted = totalSupport(receipt, cashPaid, change) >= 2;
  const items = repairItems(receipt, trusted);
  if (items) correction = [correction, `Items corrected: ${items}`].filter(Boolean).join('. ');
  const vat = vatRate != null ? repairVat(receipt, vatRate, cashPaid, change, trusted) : undefined;
  if (vat) correction = [correction, vat].filter(Boolean).join('. ');
  return {
    receipt: { ...receipt, date: normalizeDate(receipt.date) },
    source: inferenceSource ?? 'in_cloud',
    correction,
    cash: { paid: cashPaid, change },
  };
}
