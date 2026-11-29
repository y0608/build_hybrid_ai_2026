import type { GenerativeModel } from 'firebase/ai';
import { voteTotal } from './validate';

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

const prompt = (parts = 1) => `Extract data from this Bulgarian fiscal receipt${
  parts > 1 ? `, photographed in ${parts} parts from top to bottom (neighbouring parts overlap slightly: list each line once)` : ''
}. Copy text exactly as printed (Cyrillic), letter by letter.
${FIELDS}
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
  /** Two-step reading: the plain-text transcript of the photo (not saved; for the test lab). */
  transcript?: string;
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
export async function extract(model: GenerativeModel, file: Blob, onDevice: boolean): Promise<Extraction> {
  const images = onDevice ? await toDeviceTiles(file) : [await toJpegBase64(file)];
  const result = await model.generateContent([prompt(images.length), ...imageParts(images)]);
  return finish(result.response.text(), result.response.inferenceSource);
}

const transcribePrompt = (parts: number) => `Transcribe this Bulgarian fiscal receipt${
  parts > 1 ? `, photographed in ${parts} parts from top to bottom (neighbouring parts overlap slightly: write each line once)` : ''
}. Write every printed line on its own line, top to bottom, exactly as printed (Cyrillic, letter by letter, every digit).
Keep a line's left text and its right-aligned amount on the same line. Output only the receipt text.`;

/**
 * Two steps: transcribe the photo to plain text, then structure the text. Reading and lining up names, quantities and
 * prices at once is where a small model slips; reading text alone, and structuring text alone, it does well.
 */
export async function extractTwoStep(textModel: GenerativeModel, model: GenerativeModel, file: Blob): Promise<Extraction> {
  const images = await toDeviceTiles(file);
  const read = await textModel.generateContent([transcribePrompt(images.length), ...imageParts(images)]);
  const transcript = read.response.text();
  const result = await model.generateContent(
    prompt().replace('this Bulgarian fiscal receipt', 'the Bulgarian fiscal receipt text below') + `\n\nReceipt text:\n${transcript}`,
  );
  return { ...finish(result.response.text(), result.response.inferenceSource), transcript };
}

// Post-processing shared by both: repairs for known misreads, then the total vote.
function finish(json: string, inferenceSource?: 'on_device' | 'in_cloud'): Extraction {
  const { cashPaid, change, ...receipt }: Receipt & { cashPaid: number; change: number } = JSON.parse(json);
  let correction: string | undefined;
  if (cashPaid > 0) receipt.paymentMethod = 'cash';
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
  return {
    receipt: { ...receipt, date: normalizeDate(receipt.date) },
    source: inferenceSource ?? 'in_cloud',
    correction,
    cash: { paid: cashPaid, change },
  };
}
