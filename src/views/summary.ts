import { downloadCsv } from '../csv';
import type { SavedReceipt } from '../receipts';

const eur = (n: number) => `€${n.toFixed(2)}`;
const monthName = (m: string) =>
  /^\d{4}-\d{2}$/.test(m) ? new Date(`${m}-01T00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : 'No date';

/** Monthly VAT summary for the selected client: what goes into their VAT return (purchase side). */
export function renderSummary(
  el: HTMLElement,
  clientName: string,
  months: string[],
  month: string,
  list: SavedReceipt[],
  onMonth: (m: string) => void,
) {
  const total = list.reduce((a, r) => a + r.total, 0);
  const vat = list.reduce((a, r) => a + r.vat, 0);
  const flagged = list.filter((r) => r.needsReview).length;
  el.innerHTML = `
    <div class="row">
      <h2>Monthly summary</h2>
      <span class="row">
        <select id="month" class="month">${months.map((m) => `<option value="${m}" ${m === month ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select>
        <button class="secondary small" id="csv">⬇ CSV</button>
      </span>
    </div>
    <div class="stats">
      <div><span class="muted">Receipts</span><b>${list.length}</b></div>
      <div><span class="muted">Total</span><b>${eur(total)}</b></div>
      <div><span class="muted">VAT / ДДС</span><b>${eur(vat)}</b></div>
      <div><span class="muted">Net</span><b>${eur(total - vat)}</b></div>
    </div>
    ${flagged ? `<p class="review-count">⚠️ ${flagged} receipt${flagged > 1 ? 's' : ''} need${flagged > 1 ? '' : 's'} review before these numbers are final.</p>` : ''}`;
  el.querySelector<HTMLButtonElement>('#csv')!.onclick = () => downloadCsv(`${clientName} ${month || 'no-date'}.csv`, list);
  el.querySelector<HTMLSelectElement>('#month')!.onchange = (e) => onMonth((e.target as HTMLSelectElement).value);
}
