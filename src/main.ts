import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, cloudModel, deviceModel, deviceStatus, hybridModel } from './firebase';
import { extract, type Extraction } from './extract';
import { getPhoto } from './photos';
import {
  addClient, deleteReceipt, saveReceipt, updateReceipt, watchClients, watchReceipts, type Client, type SavedReceipt,
} from './receipts';
import { renderClients } from './views/clients';
import { validate } from './validate';
import { privateMode, renderDevice } from './views/device';
import { renderList } from './views/list';
import { renderSummary } from './views/summary';
import { esc, renderReview } from './views/review';
import { homeHtml, landingHtml } from './views/screens';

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
  app.innerHTML = landingHtml;
  app.querySelector<HTMLButtonElement>('#signin')!.onclick = () => signInWithPopup(auth, new GoogleAuthProvider());
}

function renderHome(user: User) {
  app.innerHTML = homeHtml;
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
  const sample = app.querySelector<HTMLButtonElement>('#sample')!;
  const selectClient = (client: Client) => {
    localStorage.setItem('clientId', client.id);
    file.onchange = () => file.files?.[0] && process(user, client, file.files[0]);
    sample.onclick = async () => {
      sample.disabled = true;
      process(user, client, await (await import('./sample')).sampleReceipt(), true);
    };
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

async function process(user: User, client: Client, file: File, sample = false) {
  unwatch();
  const url = URL.createObjectURL(file);
  const { priv, onDevice, long } = await route(file);
  app.innerHTML = `
    <div class="card">
      <p class="muted">Client: <b>${esc(client.name)}</b></p>
      ${sample ? '<p class="note">🧾 A fictional sample receipt, generated in your browser. No real shop or person.</p>' : ''}
      <img class="preview" src="${url}" alt="Receipt photo" />
      <div class="reading" role="status">
        <span class="spinner" aria-hidden="true"></span>
        <div><b id="reading">${onDevice ? '🔒 Reading on this computer with Gemini Nano…' : '☁️ Reading in the cloud…'}</b>
          <div class="muted">${onDevice ? 'Usually 10–20 s. The photo stays here.' : 'Usually a few seconds.'} <span id="secs"></span></div></div>
      </div>
    </div>`;
  const started = Date.now();
  const timer = setInterval(() => (app.querySelector('#secs')!.textContent = `· ${Math.round((Date.now() - started) / 1000)} s`), 1000);

  let result: Extraction;
  try {
    result = await chooseAndExtract(file, priv, onDevice, long, (reason) => {
      app.querySelector('#reading')!.textContent = `☁️ Re-reading in the cloud: ${reason.replace(/^On-device /, 'the on-device ')}`;
    });
  } catch (e) {
    app.innerHTML = `<div class="card"><h2>Could not read the receipt</h2><p class="muted">${esc(String(e))}</p>
      <p>Try a sharper photo, or enter it by hand later.</p><button id="back">Back</button></div>`;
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
  // Private mode: the photo never leaves the device; failed checks are highlighted in the review form instead.
  if (priv) return timed(await extract(deviceModel, file, true));
  // Long receipts exceed what the on-device model reads reliably.
  if (long) return timed(await extract(cloudModel, file, false));
  // The reason is shown to the user and saved, so it's clear why a receipt went to the cloud.
  const retry = async (retryReason: string, onDeviceResult?: unknown) => {
    console.info('Retrying in cloud:', retryReason, onDeviceResult ?? '');
    onRetry(retryReason);
    return { ...(await extract(cloudModel, file, false)), retriedInCloud: true, retryReason };
  };
  // The SDK throws (instead of falling back) when the on-device model is present but fails.
  const result = await extract(hybridModel, file, onDevice).catch((e) =>
    retry(`On-device model error: ${e instanceof Error ? e.message : e}`),
  );
  if (result.source !== 'on_device') return timed(result);
  const issues = Object.values(validate(result.receipt));
  return timed(issues.length ? await retry(`On-device result failed checks: ${issues.join('; ')}`, result.receipt) : result);
}
