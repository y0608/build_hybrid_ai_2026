// Dev-only: renders the app's screens with fake data (signing in can't be automated), for screenshots.
import type { SavedReceipt } from '../src/receipts';
import { renderClients } from '../src/views/clients';
import { renderDevice } from '../src/views/device';
import { renderList } from '../src/views/list';
import { renderReview } from '../src/views/review';
import { homeHtml, landingHtml } from '../src/views/screens';
import { renderSummary } from '../src/views/summary';

const items = [
  { name: 'ХЛЯБ БЯЛ 500Г', qty: 2, unitPrice: 1.25, price: 2.5 },
  { name: 'СИРЕНЕ КРАВЕ 400Г', qty: 1, unitPrice: 4.6, price: 4.6 },
];
const base = {
  storeName: 'БАКАЛИЯ ЛИПА ЕООД', eik: '123456786', date: '2026-11-20', total: 7.1, vat: 1.18,
  paymentMethod: 'cash' as const, items, clientId: 'c1', month: '2026-11',
};
const list: SavedReceipt[] = [
  { ...base, id: '1', storeName: 'ПЕКАРНА ЗОРНИЦА ООД', total: 12.4, vat: 0, eik: '', source: 'on_device', retriedInCloud: false, needsReview: true, seconds: 14 },
  { ...base, id: '2', source: 'on_device', retriedInCloud: false, needsReview: false, seconds: 11,
    correction: 'Total corrected from €10.00 to €7.10: cash paid − change and the VAT (at 20%) agree' },
  { ...base, id: '3', storeName: 'МАГАЗИН ПРИМЕР ЕООД', total: 32.99, vat: 5.5, source: 'in_cloud', retriedInCloud: true, needsReview: false, seconds: 21,
    retryReason: 'On-device result failed checks: Items add up to €16.34, not the total' },
  { ...base, id: '4', storeName: 'ПЛОД И ЗЕЛЕНЧУК ДЪБ ЕТ', total: 4.27, vat: 0.71, source: 'in_cloud', retriedInCloud: false, needsReview: false, seconds: 3 },
];

const view = new URLSearchParams(location.search).get('view') ?? 'home';
const app = document.querySelector<HTMLElement>('#app')!;
const home = (clients: { id: string; name: string }[], receipts: SavedReceipt[]) => {
  app.innerHTML = homeHtml;
  app.querySelector<HTMLElement>('#main')!.hidden = !clients.length;
  renderClients(app.querySelector('#clients')!, clients, clients[0], () => {}, () => {});
  renderDevice(app.querySelector('#device')!);
  const s = app.querySelector<HTMLElement>('#summary')!;
  s.hidden = !receipts.length;
  if (receipts.length) renderSummary(s, 'ПРИМЕР ЕООД', ['2026-11', '2026-10'], '2026-11', receipts, () => {});
  renderList(app.querySelector('#list')!, receipts, () => {}, () => {});
};
if (view === 'landing') app.innerHTML = landingHtml;
if (view === 'home') home([{ id: 'c1', name: 'ПРИМЕР ЕООД' }, { id: 'c2', name: 'ЛИПА ЕООД' }], list);
if (view === 'empty') home([{ id: 'c1', name: 'ПРИМЕР ЕООД' }], []);
if (view === 'noclient') home([], []);
if (view === 'review') {
  const r = list[2];
  renderReview(
    app,
    '/samples/generated/bg-medium-good-2.jpg',
    { receipt: { ...r, vat: 8.04 }, source: r.source, retriedInCloud: true, retryReason: r.retryReason, correction: list[1].correction, seconds: 21 },
    () => {},
    () => {},
  );
}
document.title = 'preview ready';
