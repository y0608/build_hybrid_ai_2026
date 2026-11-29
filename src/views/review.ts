import type { Extraction, Item, Receipt } from '../extract';
import { validate } from '../validate';

export const esc = (v: string | number) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export const badge = (e: Pick<Extraction, 'source' | 'retriedInCloud' | 'seconds'>) =>
  `<span class="badge ${e.source}">${e.source === 'on_device' ? '🔒 Processed on-device' : '☁️ Processed in cloud'}${
    e.retriedInCloud ? ' · retried' : ''
  }${e.seconds != null ? ` · ${e.seconds} s` : ''}</span>`;

const itemRow = (it: Item) => `
  <tr>
    <td><input name="name" value="${esc(it.name)}" /></td>
    <td><input class="num" name="qty" type="number" step="any" value="${it.qty}" /></td>
    <td><input class="num" name="unitPrice" type="number" step="0.01" value="${it.unitPrice ?? Math.round((it.price / it.qty) * 100) / 100}" /></td>
    <td><input class="num" name="price" type="number" step="0.01" value="${it.price}" /></td>
  </tr>`;

export function renderReview(
  app: HTMLElement,
  imageUrl: string | undefined,
  e: Extraction,
  onSave: (r: Receipt) => void,
  onCancel: () => void,
  cancelLabel = 'Discard',
) {
  const r = e.receipt;
  app.innerHTML = `
    <div class="card">
      <div class="row"><h2>Review</h2>${badge(e)}</div>
      ${e.retryReason ? `<p class="muted">↻ ${esc(e.retryReason)}. Re-read in the cloud.</p>` : ''}
      ${e.correction ? `<p class="muted">✎ ${esc(e.correction)}.</p>` : ''}
      ${imageUrl
        ? `<img class="preview" src="${imageUrl}" alt="Receipt" title="Click to zoom" />`
        : `<p class="muted no-photo">Read in Private mode: the photo is kept only in the browser that scanned it.</p>`}
      <ul class="issues"></ul>
      <form id="review">
        <label>Store<input name="storeName" value="${esc(r.storeName)}" /></label>
        <div class="grid">
          <label>EIK / BULSTAT<input name="eik" inputmode="numeric" value="${esc(r.eik)}" /></label>
          <label>Date<input name="date" type="date" value="${esc(r.date)}" /></label>
          <label>Total (EUR)<input name="total" type="number" step="0.01" value="${r.total}" /></label>
          <label>VAT / ДДС (EUR)<input name="vat" type="number" step="0.01" value="${r.vat}" /></label>
        </div>
        <label>Payment
          <select name="paymentMethod">
            ${['cash', 'card', 'unknown'].map((m) => `<option ${m === r.paymentMethod ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </label>
        <table class="items">
          <thead><tr class="muted"><td>Item</td><td>Qty</td><td>Unit</td><td>Total</td></tr></thead>
          <tbody>${r.items.map(itemRow).join('')}</tbody>
        </table>
        <p><button type="button" class="secondary" id="add">+ Add item</button></p>
        <div class="row">
          <button type="button" class="secondary" id="cancel">${cancelLabel}</button>
          <button type="submit">Save</button>
        </div>
      </form>
    </div>`;

  const img = app.querySelector<HTMLImageElement>('.preview');
  if (img) img.onclick = () => img.classList.toggle('zoom');
  const form = app.querySelector<HTMLFormElement>('#review')!;
  const tbody = form.querySelector('tbody')!;
  form.querySelector<HTMLButtonElement>('#add')!.onclick = () =>
    tbody.insertAdjacentHTML('beforeend', itemRow({ name: '', qty: 1, unitPrice: 0, price: 0 }));
  form.querySelector<HTMLButtonElement>('#cancel')!.onclick = onCancel;

  // Highlight fields that fail the checks, live as the user corrects them.
  const issuesEl = app.querySelector<HTMLUListElement>('.issues')!;
  const check = () => {
    const issues = validate(readForm(form));
    form.querySelectorAll<HTMLElement>('[name]').forEach((el) => el.classList.toggle('warn', (el as HTMLInputElement).name in issues));
    form.querySelector('.items')!.classList.toggle('warn', 'items' in issues);
    issuesEl.innerHTML = Object.values(issues).map((m) => `<li>⚠️ ${m}</li>`).join('');
  };
  form.oninput = check;
  check();
  form.onsubmit = (ev) => {
    ev.preventDefault();
    form.querySelector<HTMLButtonElement>('[type=submit]')!.disabled = true;
    onSave(readForm(form));
  };
}

export function readForm(form: HTMLFormElement): Receipt {
  const f = new FormData(form);
  const s = (k: string) => String(f.get(k) ?? '').trim();
  const names = f.getAll('name'), qtys = f.getAll('qty'), units = f.getAll('unitPrice'), prices = f.getAll('price');
  return {
    storeName: s('storeName'),
    eik: s('eik'),
    date: s('date'),
    total: Number(s('total')),
    vat: Number(s('vat')),
    paymentMethod: s('paymentMethod') as Receipt['paymentMethod'],
    items: names
      .map((n, i) => ({ name: String(n).trim(), qty: Number(qtys[i]), unitPrice: Number(units[i]), price: Number(prices[i]) }))
      .filter((it) => it.name),
  };
}
