import type { Receipt } from './extract';

// Bulgarian EIK checksum: weights 1..8, or 3..10 when the first remainder is 10.
export function validEik(eik: string) {
  if (!/^\d{9}(\d{4})?$/.test(eik)) return false;
  const d = [...eik.slice(0, 9)].map(Number);
  let s = d.slice(0, 8).reduce((a, x, i) => a + x * (i + 1), 0) % 11;
  if (s === 10) s = (d.slice(0, 8).reduce((a, x, i) => a + x * (i + 3), 0) % 11) % 10;
  return s === d[8];
}

/** Returns a message per field that looks wrong; empty means the extraction passed every check. */
export function validate(r: Receipt): Partial<Record<keyof Receipt, string>> {
  const issues: Partial<Record<keyof Receipt, string>> = {};
  if (!r.storeName) issues.storeName = 'Missing store name';
  if (r.eik && !validEik(r.eik)) issues.eik = 'EIK checksum does not match';
  // Bulgarian fiscal receipts always print the seller's EIK (foreign receipts don't have one).
  else if (!r.eik && /[А-Яа-я]/.test(r.storeName + r.items.map((it) => it.name).join(''))) issues.eik = 'Missing EIK (Bulgarian receipts always show one)';
  const d = new Date(r.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || isNaN(+d) || d.getFullYear() < 2000 || +d > Date.now())
    issues.date = 'Not a valid date';
  // A misread year still makes a valid date; receipts for this month's VAT return are rarely over a year old.
  else if (Date.now() - +d > 400 * 864e5) issues.date = 'Date is more than a year ago: check the year';
  if (!(r.total > 0)) issues.total = 'Total must be above 0';
  // VAT is included in the gross price; at the 20% top rate it is at most total / 6.
  if (r.vat < 0 || r.vat > r.total / 6 + 0.01) issues.vat = 'VAT cannot exceed 20% of the net amount';
  // Each line: qty × unit price = line total (receipts round to the cent). Older receipts have no unitPrice.
  const bad = r.items.find((it) => it.unitPrice != null && Math.abs(it.qty * it.unitPrice - it.price) > 0.011);
  if (bad) issues.items = `${bad.name || 'An item'}: ${bad.qty} × €${bad.unitPrice!.toFixed(2)} is not €${bad.price.toFixed(2)}`;
  const sum = r.items.reduce((a, it) => a + it.price, 0);
  // Receipts add up to the cent (±0.02 for rounding).
  if (r.items.length && Math.abs(sum - r.total) > 0.02)
    issues.items = `Items add up to €${sum.toFixed(2)}, not the total`;
  return issues;
}

/**
 * Small models often misread the total while getting the line items right. When the items sum disagrees with the total,
 * VAT breaks the tie: at the 20% rate VAT = gross / 6. If VAT matches the items sum (and not the printed total), the total
 * was misread, so use the sum. Otherwise (a missed item, mixed 9%/20% rates) return undefined and let the caller escalate.
 */
export function correctTotal(r: Receipt): Receipt | undefined {
  const sum = Math.round(r.items.reduce((a, it) => a + it.price, 0) * 100) / 100;
  const matches = (gross: number) => Math.abs(r.vat - gross / 6) <= 0.02;
  if (!r.items.length || !validate(r).items || !matches(sum) || matches(r.total)) return undefined;
  return { ...r, total: sum };
}
