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
  // A summary line read as a product means the names drifted off their prices.
  const summary = r.items.find((it) => /МЕЖДИННА|ОБЩА СУМА|^ДДС|В БРОЙ|РЕСТО|SUBTOTAL|^TOTAL|^CHANGE/i.test(it.name.trim()));
  if (summary) issues.items = `"${summary.name}" is a total line, not a product: the item names may be shifted`;
  return issues;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Small models often misread the total (most often as the cash handed over) while other numbers on the receipt are right.
 * The receipt states its total several ways: the printed total, the sum of the line items, cash paid − change, and
 * VAT × 6 (VAT is 1/6 of the gross at 20%). The value most of them agree on wins; returns a corrected total and the reason,
 * or undefined when the printed total is as well supported as anything else.
 */
function totalSources(r: Receipt, cashPaid: number, change: number): [string, number | null, number][] {
  const fromCash = change > 0 ? change : cashPaid;
  // Nano often reads the change but not the cash paid, and takes the banknote (5, 10, 20…) as the total.
  const banknote = cashPaid === 0 && change > 0 && change < r.total && Math.abs(r.total / 5 - Math.round(r.total / 5)) < 1e-6;
  return [
    ['the printed total', r.total, 0.005],
    ['the line items', r.items.length ? round2(r.items.reduce((a, it) => a + it.price, 0)) : null, 0.02],
    ['cash paid − change', change > 0 && cashPaid > change ? round2(cashPaid - change) : null, 0.005],
    // The most common misread: the cash handed over taken as the total, and the change read correctly (sometimes into the
    // cashPaid field). Alone this is one vote against the printed total's one, so it needs the items or VAT to win.
    ['the printed total read as the cash handed over, minus the change', fromCash > 0 && fromCash < r.total ? round2(r.total - fromCash) : null, 0.005],
    // A round banknote "total" with change but no cash paid read is the same misread, seen from the other side.
    ['change given from a round banknote', banknote ? round2(r.total - change) : null, 0.005],
    ['the VAT (at 20%)', r.vat > 0 ? round2(r.vat * 6) : null, 0.04],
  ];
}

const agreeing = (sources: [string, number | null, number][], v: number) =>
  sources.filter(([, x, tol]) => x != null && Math.abs(x - v) <= tol);

/** How many ways of reading the total agree with the printed one (1 = only itself). */
export const totalSupport = (r: Receipt, cashPaid: number, change: number) =>
  agreeing(totalSources(r, cashPaid, change), r.total).length;

export function voteTotal(r: Receipt, cashPaid: number, change: number): { total: number; reason: string } | undefined {
  const sources = totalSources(r, cashPaid, change);
  const agree = (v: number) => agreeing(sources, v);
  let best = { total: r.total, votes: agree(r.total) };
  for (const [, x] of sources) if (x != null && agree(x).length > best.votes.length) best = { total: x, votes: agree(x) };
  if (best.total === r.total || best.votes.length < 2) return undefined;
  return { total: best.total, reason: best.votes.map(([name]) => name).join(' and ') };
}

/**
 * Line-item repairs the rest of the receipt can confirm. A quantity of 0 is a misread 1. And when the total is backed by
 * another source (`totalTrusted`) but the items miss it by exactly a whole number of one item's unit price, and no other
 * item fits, that item's quantity line was misread. Returns what changed, or undefined.
 */
export function repairItems(r: Receipt, totalTrusted: boolean): string | undefined {
  const fixed: string[] = [];
  for (const it of r.items)
    if (it.qty <= 0 && it.unitPrice && Math.abs(it.price - it.unitPrice) < 0.011) {
      it.qty = 1;
      fixed.push(`${it.name}: quantity 0 → 1`);
    }
  const gap = round2(r.total - r.items.reduce((a, it) => a + it.price, 0));
  // Only upwards: a dropped quantity line makes an item too cheap; a lower quantity would hide some other error.
  if (totalTrusted && gap > 0.02) {
    const fits = r.items
      .map((it) => ({ it, k: it.unitPrice ? Math.round(gap / it.unitPrice) : 0 }))
      .filter(({ it, k }) => k >= 1 && k <= 9 && Math.abs(k * it.unitPrice! - gap) < 0.005 &&
        Math.abs(it.qty * it.unitPrice! - it.price) <= 0.011);
    if (fits.length === 1) {
      const { it, k } = fits[0];
      fixed.push(`${it.name}: quantity ${it.qty} → ${it.qty + k} (the items now add up to the total)`);
      it.qty += k;
      it.price = round2(it.qty * it.unitPrice!);
    }
  }
  return fixed.length ? fixed.join('; ') : undefined;
}

/**
 * When the VAT amount is impossible, or is really another amount (the total, the cash or the change), recompute it from a
 * confirmed total and the printed rate. A plausible VAT is never touched, so mixed-rate receipts keep their printed sum.
 */
export function repairVat(r: Receipt, rate: number, cashPaid: number, change: number, totalTrusted: boolean): string | undefined {
  if (!totalTrusted || ![9, 20].includes(Math.round(rate)) || Math.abs(rate - Math.round(rate)) > 0.01) return undefined;
  const misplaced = [r.total, cashPaid, change].some((x) => x > 0 && Math.abs(x - r.vat) < 0.005);
  if (!validate(r).vat && !misplaced) return undefined;
  const vat = round2((r.total * rate) / (100 + rate));
  const was = r.vat;
  r.vat = vat;
  return `VAT corrected from €${was.toFixed(2)} to €${vat.toFixed(2)}: the printed ${Math.round(rate)} % rate applied to the confirmed total`;
}
