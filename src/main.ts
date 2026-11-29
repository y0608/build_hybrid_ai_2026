import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, cloudModel, deviceModel, deviceStatus, hybridModel } from './firebase';
import { extract, type Extraction } from './extract';
import { getPhoto } from './photos';
import {
  addClient, deleteReceipt, saveReceipt, updateReceipt, watchClients, watchReceipts, type Client, type SavedReceipt,
} from './receipts';
import { renderClients } from './views/clients';
import { correctTotal, validate } from './validate';
import { privateMode, renderDevice } from './views/device';
import { renderList } from './views/list';
import { renderSummary } from './views/summary';
import { esc, renderReview } from './views/review';

const app = document.querySelector<HTMLElement>('#app')!;
const account = document.querySelector<HTMLElement>('#account')!;
let unwatch = () => {};

// Mass import runs in the background and keeps going while the user opens or edits other receipts.
const importer = { queue: [] as { file: File; client: Client }[], current: '', done: 0, total: 0, failed: [] as string[] };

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
      <h2>Turn your clients' receipt photos into VAT-ready numbers</h2>
      <p>For accountants and bookkeepers who get piles of Bulgarian fiscal receipts by email and chat.
         Import a batch of photos and get the store, EIK, date, total and VAT for each one, sorted by client and month.</p>
      <ul class="points">
        <li>🔒 <b>Private by default on desktop Chrome:</b> photos are read by Gemini Nano on your laptop, not by a cloud AI. Private mode keeps them on the laptop entirely.</li>
        <li>✅ <b>Checked, not trusted:</b> EIK checksum, date and VAT checks flag the receipts that need a human look.
            On-device results that fail are re-read in the cloud, unless you keep Private mode on.</li>
        <li>📊 <b>Monthly summary per client:</b> total, VAT and net for the VAT return.</li>
      </ul>
      <button class="big" id="signin">Sign in with Google</button>
    </div>`;
  app.querySelector<HTMLButtonElement>('#signin')!.onclick = () => signInWithPopup(auth, new GoogleAuthProvider());
}

function renderHome(user: User) {
  app.innerHTML = `
    <div class="card" id="clients"><p class="muted">Loading clients…</p></div>
    <div id="main" hidden>
      <div class="card">
        <div class="actions">
          <button class="big" id="scan">📷 Scan receipt</button>
          <button class="big secondary" id="import">🗂 Import photos</button>
        </div>
        <input id="file" type="file" accept="image/*" capture="environment" hidden />
        <input id="files" type="file" accept="image/*" multiple hidden />
        <div id="import-progress"></div>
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
  const files = app.querySelector<HTMLInputElement>('#files')!;
  app.querySelector<HTMLButtonElement>('#scan')!.onclick = () => file.click();
  app.querySelector<HTMLButtonElement>('#import')!.onclick = () => files.click();
  renderDevice(app.querySelector<HTMLElement>('#device')!);
  renderImport();

  let unwatchList = () => {};
  const selectClient = (client: Client) => {
    localStorage.setItem('clientId', client.id);
    file.onchange = () => file.files?.[0] && process(user, client, file.files[0]);
    files.onchange = () => {
      if (!importer.queue.length && !importer.current) Object.assign(importer, { done: 0, total: 0, failed: [] });
      const added = [...(files.files ?? [])].map((f) => ({ file: f, client }));
      importer.queue.push(...added);
      importer.total += added.length;
      files.value = '';
      runImport(user);
    };
    unwatchList();
    let all: SavedReceipt[] = [];
    let month = '';
    // Summary and list both show one month; defaults to the latest month with receipts.
    const show = () => {
      const months = [...new Set(all.map((r) => r.month))].sort().reverse();
      if (!months.includes(month)) month = months[0];
      const inMonth = all.filter((r) => r.month === month);
      summaryEl.hidden = !all.length;
      if (all.length) renderSummary(summaryEl, client.name, months, month, inMonth, (m) => ((month = m), show()));
      renderList(listEl, inMonth, (r) => openReceipt(user, r), (id) => deleteReceipt(user.uid, id));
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

/** Progress of the background import, drawn into the home screen whenever it is showing. */
function renderImport() {
  const el = document.querySelector<HTMLElement>('#import-progress');
  if (!el) return;
  document.querySelector<HTMLButtonElement>('#scan')!.disabled = !!importer.current;
  const { done, total, failed, current } = importer;
  if (!total) return void (el.innerHTML = '');
  el.innerHTML = current
    ? `<p class="muted">Reading ${done + 1} of ${total}: ${esc(current)}…</p><progress max="${total}" value="${done}"></progress>`
    : `<div class="row"><p class="muted">Imported ${total - failed.length} of ${total} receipts. Ones that need review are flagged ⚠️ at the top of their month.
         ${failed.length ? `<br>Could not read: ${failed.map(esc).join(', ')}` : ''}</p>
       <button class="secondary small" id="dismiss">OK</button></div>`;
  el.querySelector<HTMLButtonElement>('#dismiss')?.addEventListener('click', () => {
    importer.total = 0;
    renderImport();
  });
}

/** Reads queued photos one at a time (on-device inference is sequential; also stays under cloud rate limits). */
async function runImport(user: User) {
  if (importer.current) return;
  while (importer.queue.length) {
    const { file, client } = importer.queue.shift()!;
    importer.current = file.name;
    renderImport();
    try {
      const { priv, onDevice, long } = await route(file);
      const result = await chooseAndExtract(file, priv, onDevice, long);
      saveReceipt(user.uid, client.id, result.receipt, result, file, priv);
    } catch (e) {
      console.warn(file.name, e);
      importer.failed.push(file.name);
    }
    importer.done++;
  }
  importer.current = '';
  renderImport();
}

async function openReceipt(user: User, r: SavedReceipt) {
  unwatch();
  renderReview(
    app,
    await getPhoto(user.uid, r.id),
    { receipt: r, source: r.source, retriedInCloud: r.retriedInCloud, retryReason: r.retryReason, correction: r.correction, seconds: r.seconds },
    (receipt) => {
      updateReceipt(user.uid, r.id, receipt);
      renderHome(user);
    },
    () => renderHome(user),
    'Back',
  );
}

/** What the fallback rules need to know about this photo and browser. */
async function route(file: File) {
  const [status, { width, height }] = await Promise.all([deviceStatus(), createImageBitmap(file)]);
  const priv = privateMode() && status !== 'unavailable';
  return { priv, onDevice: priv || status === 'available', long: height > 3 * width };
}

async function process(user: User, client: Client, file: File) {
  unwatch();
  const url = URL.createObjectURL(file);
  const { priv, onDevice, long } = await route(file);
  app.innerHTML = `
    <div class="card">
      <p class="muted">Client: <b>${esc(client.name)}</b></p>
      <img class="preview" src="${url}" alt="Receipt" />
      <p class="muted"><span id="reading">${onDevice ? '🔒 Reading on your device…' : '☁️ Reading in the cloud…'}</span> <span id="secs"></span></p>
    </div>`;
  const started = Date.now();
  const timer = setInterval(() => (app.querySelector('#secs')!.textContent = `${Math.round((Date.now() - started) / 1000)} s`), 1000);

  let result: Extraction;
  try {
    result = await chooseAndExtract(file, priv, onDevice, long, (reason) => {
      app.querySelector('#reading')!.textContent = `${reason}. ☁️ Re-reading in the cloud…`;
    });
  } catch (e) {
    app.innerHTML = `<div class="card"><p>Could not read the receipt: ${esc(String(e))}</p>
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
      saveReceipt(user.uid, client.id, receipt, result, file, priv);
      renderHome(user);
    },
    () => renderHome(user),
  );
}

/** Fallback rules (plan.md section 4), timed so the badge can show how long reading took. */
async function chooseAndExtract(
  file: File,
  priv: boolean,
  onDevice: boolean,
  long: boolean,
  onRetry: (reason: string) => void = () => {},
): Promise<Extraction> {
  const started = performance.now();
  const timed = (e: Extraction) => ({ ...e, seconds: Math.round((performance.now() - started) / 1000) });
  // On-device results: fix a misread total when the items and VAT agree on another one.
  const corrected = (e: Extraction): Extraction => {
    const receipt = correctTotal(e.receipt);
    if (!receipt) return e;
    console.info(`Total corrected from ${e.receipt.total} to ${receipt.total}: items and VAT agree`);
    const correction = `Total corrected from €${e.receipt.total.toFixed(2)}: the line items and the VAT both point to €${receipt.total.toFixed(2)}`;
    return { ...e, receipt, correction };
  };
  // Private mode: the photo never leaves the device; failed checks are highlighted in the review form instead.
  if (priv) return timed(corrected(await extract(deviceModel, file, true)));
  // Long receipts exceed what the on-device model reads reliably.
  if (long) return timed(await extract(cloudModel, file, false));
  // The reason is shown to the user and saved, so it's clear why a receipt went to the cloud.
  const retry = async (retryReason: string, onDeviceResult?: unknown) => {
    console.info('Retrying in cloud:', retryReason, onDeviceResult ?? '');
    onRetry(retryReason);
    return { ...(await extract(cloudModel, file, false)), retriedInCloud: true, retryReason };
  };
  // The SDK throws (instead of falling back) when the on-device model is present but fails.
  const raw = await extract(hybridModel, file, onDevice).catch((e) =>
    retry(`On-device model error: ${e instanceof Error ? e.message : e}`),
  );
  if (raw.source !== 'on_device') return timed(raw);
  const result = corrected(raw);
  const issues = Object.values(validate(result.receipt));
  return timed(issues.length ? await retry(`On-device result failed checks: ${issues.join('; ')}`, result.receipt) : result);
}
