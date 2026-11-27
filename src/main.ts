import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, cloudModel, deviceModel, deviceStatus, hybridModel } from './firebase';
import { extract, type Extraction } from './extract';
import { addClient, deleteReceipt, saveReceipt, watchClients, watchReceipts, type Client, type SavedReceipt } from './receipts';
import { renderClients } from './views/clients';
import { validate } from './validate';
import { privateMode, renderDevice } from './views/device';
import { renderList } from './views/list';
import { renderSummary } from './views/summary';
import { esc, renderReview } from './views/review';

const app = document.querySelector<HTMLElement>('#app')!;
const account = document.querySelector<HTMLElement>('#account')!;
let unwatch = () => {};

onAuthStateChanged(auth, (user) => {
  unwatch();
  if (user) {
    account.innerHTML = `<span class="muted">${user.email}</span> <button class="secondary small" id="signout">Sign out</button>`;
    account.querySelector<HTMLButtonElement>('#signout')!.onclick = () => signOut(auth);
    renderHome(user);
  } else {
    account.innerHTML = '';
    renderSignIn();
  }
});

function renderSignIn() {
  app.innerHTML = `
    <div class="card">
      <h2>Scan Bulgarian receipts in seconds</h2>
      <p>Photograph a fiscal receipt and get the store, EIK, date, total, VAT and line items as data you can review,
         keep and hand to your accountant. On desktop Chrome the photo is read on your device and never uploaded.</p>
      <button class="big" id="signin">Sign in with Google</button>
    </div>`;
  app.querySelector<HTMLButtonElement>('#signin')!.onclick = () => signInWithPopup(auth, new GoogleAuthProvider());
}

function renderHome(user: User) {
  app.innerHTML = `
    <div class="card" id="clients"><p class="muted">Loading clients…</p></div>
    <div id="main" hidden>
      <div class="card">
        <button class="big" id="scan">📷 Scan receipt</button>
        <input id="file" type="file" accept="image/*" capture="environment" hidden />
      </div>
      <div class="card" id="device"></div>
      <div class="card" id="summary" hidden></div>
      <div id="list"><p class="muted">Loading…</p></div>
    </div>`;
  const clientsEl = app.querySelector<HTMLElement>('#clients')!;
  const main = app.querySelector<HTMLElement>('#main')!;
  const listEl = app.querySelector<HTMLElement>('#list')!;
  const summaryEl = app.querySelector<HTMLElement>('#summary')!;
  const file = app.querySelector<HTMLInputElement>('#file')!;
  app.querySelector<HTMLButtonElement>('#scan')!.onclick = () => file.click();
  renderDevice(app.querySelector<HTMLElement>('#device')!);

  let unwatchList = () => {};
  const selectClient = (client: Client) => {
    localStorage.setItem('clientId', client.id);
    file.onchange = () => file.files?.[0] && process(user, client, file.files[0]);
    unwatchList();
    let all: SavedReceipt[] = [];
    let month = '';
    // Summary and list both show one month; defaults to the latest month with receipts.
    const show = () => {
      const months = [...new Set(all.map((r) => r.month))].sort().reverse();
      if (!months.includes(month)) month = months[0];
      const inMonth = all.filter((r) => r.month === month);
      summaryEl.hidden = !all.length;
      if (all.length) renderSummary(summaryEl, months, month, inMonth, (m) => ((month = m), show()));
      renderList(listEl, inMonth, (id) => deleteReceipt(user.uid, id));
    };
    unwatchList = watchReceipts(user.uid, client.id, (list) => ((all = list), show()));
  };
  const unwatchClients = watchClients(user.uid, (list) => {
    const current = list.find((c) => c.id === localStorage.getItem('clientId')) ?? list[0];
    main.hidden = !current;
    renderClients(clientsEl, list, current, (name) => localStorage.setItem('clientId', addClient(user.uid, name)), selectClient);
    if (current) selectClient(current);
  });
  unwatch = () => {
    unwatchClients();
    unwatchList();
  };
}

async function process(user: User, client: Client, file: File) {
  unwatch();
  const url = URL.createObjectURL(file);
  const [status, { width, height }] = await Promise.all([deviceStatus(), createImageBitmap(file)]);
  const priv = privateMode() && status !== 'unavailable';
  const onDevice = priv || status === 'available';
  app.innerHTML = `
    <div class="card">
      <p class="muted">Client: <b>${esc(client.name)}</b></p>
      <img class="preview" src="${url}" alt="Receipt" />
      <p class="muted">${onDevice ? '🔒 Reading on your device…' : '☁️ Reading in the cloud…'} <span id="secs"></span></p>
    </div>`;
  const started = Date.now();
  const timer = setInterval(() => (app.querySelector('#secs')!.textContent = `${Math.round((Date.now() - started) / 1000)} s`), 1000);

  let result: Extraction;
  try {
    result = await chooseAndExtract(file, priv, height > 3 * width);
  } catch (e) {
    app.innerHTML = `<div class="card"><p>Could not read the receipt: ${String(e).replace(/</g, '&lt;')}</p>
      <button id="back">Back</button></div>`;
    app.querySelector<HTMLButtonElement>('#back')!.onclick = () => renderHome(user);
    return;
  } finally {
    clearInterval(timer);
  }
  renderReview(
    app,
    url,
    result,
    (receipt) => {
      // Not awaited: with the offline cache the write lands locally first and the list updates immediately.
      saveReceipt(user.uid, client.id, receipt, result);
      renderHome(user);
    },
    () => renderHome(user),
  );
}

/** Fallback rules (plan.md section 4). */
async function chooseAndExtract(file: File, priv: boolean, long: boolean): Promise<Extraction> {
  // Private mode: the photo never leaves the device; failed checks are highlighted in the review form instead.
  if (priv) return extract(deviceModel, file);
  // Long receipts exceed what the on-device model reads reliably.
  if (long) return extract(cloudModel, file);
  const retry = async (reason: unknown) => {
    console.info('Retrying in cloud:', reason);
    return { ...(await extract(cloudModel, file)), retriedInCloud: true };
  };
  // The SDK throws (instead of falling back) when the on-device model is present but fails.
  const result = await extract(hybridModel, file).catch(retry);
  if (result.source !== 'on_device') return result;
  const issues = validate(result.receipt);
  return Object.keys(issues).length ? retry(issues) : result;
}
