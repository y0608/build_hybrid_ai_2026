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
  const bulgarian = /[А-Яа-я]/.test(r.storeName + r.items.map((it) => it.name).join(''));
  if (!r.eik && bulgarian) issues.eik = 'Missing EIK (Bulgarian receipts always show one)';
  const d = new Date(r.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || isNaN(+d) || d.getFullYear() < 2000 || +d > Date.now())
    issues.date = 'Not a valid date';
  // A misread year still makes a valid date; receipts for this month's VAT return are rarely over a year old.
  else if (Date.now() - +d > 400 * 864e5) issues.date = 'Date is more than a year ago: check the year';
  if (!(r.total > 0)) issues.total = 'Total must be above 0';
  // VAT is included in the gross price; at the 20% top rate it is at most total / 6.
  if (r.vat < 0 || r.vat > r.total / 6 + 0.01) issues.vat = 'VAT cannot exceed 20% of the net amount';
  // Bulgarian rates are 20% and 9%, so VAT is at least 9/109 of the gross. Shops not registered for VAT print none.
  else if (bulgarian && r.vat === 0) issues.vat = 'No VAT read: check whether the shop charges VAT';
  else if (bulgarian && r.vat < (r.total * 9) / 109 - 0.02) issues.vat = 'VAT is too small for Bulgarian rates (9% or 20%)';
  // Each line: qty × unit price = line total (receipts round to the cent). Older receipts have no unitPrice.
  const bad = r.items.find((it) => it.unitPrice != null && Math.abs(it.qty * it.unitPrice - it.price) > 0.011);
  if (bad) issues.items = `${bad.name || 'An item'}: ${bad.qty} × €${bad.unitPrice!.toFixed(2)} is not €${bad.price.toFixed(2)}`;
  const sum = r.items.reduce((a, it) => a + it.price, 0);
  // Receipts add up to the cent (±0.02 for rounding).
  if (r.items.length && Math.abs(sum - r.total) > 0.02)
    issues.items = `Items add up to €${sum.toFixed(2)}, not the total`;
  return issues;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Small models often misread the total (most often as the cash handed over) while other numbers on the receipt are right.
 * The receipt states its total several ways: the printed total, the sum of the line items, cash paid − change, and
 * VAT × 6 (VAT is 1/6 of the gross at 20%). The value most of them agree on wins; returns a corrected total and the reason,
 * or undefined when the printed total is as well supported as anything else.
 */
export function voteTotal(r: Receipt, cashPaid: number, change: number): { total: number; reason: string } | undefined {
  const sources: [string, number | null, number][] = [
    ['the printed total', r.total, 0.005],
    ['the line items', r.items.length ? round2(r.items.reduce((a, it) => a + it.price, 0)) : null, 0.02],
    ['cash paid − change', change > 0 && cashPaid > change ? round2(cashPaid - change) : null, 0.005],
    // The most common misread: the cash handed over taken as the total, and the change read correctly (sometimes into the
    // cashPaid field). Alone this is one vote against the printed total's one, so it needs the items or VAT to win.
    ['the printed total read as the cash handed over, minus the change', (() => {
      const c = change > 0 ? change : cashPaid;
      return c > 0 && c < r.total ? round2(r.total - c) : null;
    })(), 0.005],
    ['the VAT (at 20%)', r.vat > 0 ? round2(r.vat * 6) : null, 0.04],
  ];
  const agree = (v: number) => sources.filter(([, x, tol]) => x != null && Math.abs(x - v) <= tol);
  let best = { total: r.total, votes: agree(r.total) };
  for (const [, x] of sources) if (x != null && agree(x).length > best.votes.length) best = { total: x, votes: agree(x) };
  if (best.total === r.total || best.votes.length < 2) return undefined;
  return { total: best.total, reason: best.votes.map(([name]) => name).join(' and ') };
}
