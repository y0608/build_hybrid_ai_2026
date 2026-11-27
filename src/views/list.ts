import type { SavedReceipt } from '../receipts';
import { badge, esc } from './review';

export function renderList(el: HTMLElement, list: SavedReceipt[], onDelete: (id: string) => void) {
  if (!list.length) {
    el.innerHTML = `<p class="muted">No receipts yet. Scan your first one above.</p>`;
    return;
  }
  el.innerHTML = list
    .map(
      (r) => `
      <div class="card receipt">
        <div class="row">
          <div>
            <b>${esc(r.storeName || 'Unknown store')}</b>
            <div class="muted">${esc(r.date)}${r.eik ? ` · EIK ${esc(r.eik)}` : ''} · ${esc(r.paymentMethod)}</div>
          </div>
          <div class="amount">€${r.total.toFixed(2)}<div class="muted">VAT €${r.vat.toFixed(2)}</div></div>
        </div>
        <div class="row">${badge(r)}<button class="secondary small" data-delete="${r.id}">Delete</button></div>
      </div>`,
    )
    .join('');
  el.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach((b) => {
    b.onclick = () => confirm('Delete this receipt?') && onDelete(b.dataset.delete!);
  });
}
