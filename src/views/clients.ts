import type { Client } from '../receipts';
import { esc } from './review';

/** Client picker: every receipt belongs to a client (the company whose VAT return it goes into). */
export function renderClients(
  el: HTMLElement,
  list: Client[],
  current: Client | undefined,
  onAdd: (name: string) => void,
  onSelect: (c: Client) => void,
) {
  el.innerHTML = `
    <div class="row" ${current ? '' : 'hidden'}>
      <label class="client">Client
        <select id="client">${list.map((c) => `<option value="${c.id}" ${c === current ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      </label>
      <button class="secondary small" id="new">+ New client</button>
    </div>
    <form class="row" id="add" ${current ? 'hidden' : ''}>
      <label class="client">${current ? 'New client' : '<b>Welcome.</b> Add your first client, the company whose receipts you file, to start scanning.'}
        <input id="name" placeholder="e.g. ПРИМЕР ЕООД" required />
      </label>
      <button>Add</button>
    </form>`;
  const form = el.querySelector<HTMLFormElement>('#add')!;
  const name = el.querySelector<HTMLInputElement>('#name')!;
  el.querySelector<HTMLSelectElement>('#client')!.onchange = (e) =>
    onSelect(list.find((c) => c.id === (e.target as HTMLSelectElement).value)!);
  el.querySelector<HTMLButtonElement>('#new')!.onclick = () => {
    form.hidden = false;
    name.focus();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (name.value.trim()) onAdd(name.value.trim());
  };
}
