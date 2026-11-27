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
  // Fiscal receipts must print the seller's EIK; on-device results have no item sum to cross-check, so this matters.
  if (!r.eik) issues.eik = 'Missing EIK (every fiscal receipt shows one)';
  else if (!validEik(r.eik)) issues.eik = 'EIK checksum does not match';
  const d = new Date(r.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || isNaN(+d) || d.getFullYear() < 2000 || +d > Date.now())
    issues.date = 'Not a valid date';
  if (!(r.total > 0)) issues.total = 'Total must be above 0';
  // VAT is included in the gross price; at the 20% top rate it is at most total / 6.
  if (r.vat < 0 || r.vat > r.total / 6 + 0.01) issues.vat = 'VAT cannot exceed 20% of the net amount';
  const sum = r.items.reduce((a, it) => a + it.price, 0);
  if (r.items.length && Math.abs(sum - r.total) > Math.max(0.02, r.total * 0.02))
    issues.items = `Items add up to €${sum.toFixed(2)}, not the total`;
  return issues;
}
