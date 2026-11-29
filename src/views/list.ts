import type { SavedReceipt } from '../receipts';
import { badge, esc } from './review';

export function renderList(el: HTMLElement, list: SavedReceipt[], onOpen: (r: SavedReceipt) => void, onDelete: (id: string) => void) {
  if (!list.length) {
    el.innerHTML = `<div class="card empty"><span aria-hidden="true">🧾</span><b>No receipts for this client yet</b>
      <p class="muted">Scan or import photos above, or try the fictional sample receipt.</p></div>`;
    return;
  }
  el.innerHTML = list
    .map(
      (r) => `
      <div class="card receipt ${r.needsReview ? 'flagged' : ''}" data-open="${r.id}" tabindex="0" role="button"
        aria-label="Open receipt from ${esc(r.storeName || 'unknown store')}, €${r.total.toFixed(2)}">
        <div class="row">
          <div>
            <b>${esc(r.storeName || 'Unknown store')}</b>
            <div class="muted">${esc(r.date)}${r.eik ? ` · EIK ${esc(r.eik)}` : ''} · ${esc(r.paymentMethod)}</div>
          </div>
          <div class="amount">€${r.total.toFixed(2)}<div class="muted">VAT €${r.vat.toFixed(2)}</div></div>
        </div>
        <div class="row">
          <span class="badges">${badge(r)}${r.correction ? `<span class="badge fixed" title="${esc(r.correction)}">✎ Total corrected</span>` : ''}${
            r.needsReview ? '<span class="badge review">⚠️ Needs review</span>' : ''
          }</span>
          <button class="secondary small" data-delete="${r.id}">Delete</button>
        </div>
      </div>`,
    )
    .join('');
  el.querySelectorAll<HTMLElement>('[data-open]').forEach((card) => {
    card.onkeydown = (e) => e.key === 'Enter' && e.target === card && card.click();
    card.onclick = (e) => {
      const del = (e.target as HTMLElement).closest<HTMLElement>('[data-delete]');
      if (!del) return onOpen(list.find((r) => r.id === card.dataset.open)!);
      if (confirm('Delete this receipt?')) onDelete(del.dataset.delete!);
    };
  });
}
