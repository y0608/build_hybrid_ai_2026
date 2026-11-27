import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, cloudModel, hybridModel } from './firebase';
import { extract, type Extraction } from './extract';
import { deleteReceipt, saveReceipt, watchReceipts } from './receipts';
import { renderList } from './views/list';
import { renderReview } from './views/review';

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
    <div class="card">
      <button class="big" id="scan">📷 Scan receipt</button>
      <input id="file" type="file" accept="image/*" capture="environment" hidden />
    </div>
    <h2>Receipts</h2>
    <div id="list"><p class="muted">Loading…</p></div>`;
  const file = app.querySelector<HTMLInputElement>('#file')!;
  app.querySelector<HTMLButtonElement>('#scan')!.onclick = () => {
    // Needs a user gesture; starts the model download on first use, a no-op on browsers without it.
    hybridModel.initializeDeviceModel().catch(() => {});
    file.click();
  };
  file.onchange = () => file.files?.[0] && process(user, file.files[0]);
  const listEl = app.querySelector<HTMLElement>('#list')!;
  unwatch = watchReceipts(user.uid, (list) => renderList(listEl, list, (id) => deleteReceipt(user.uid, id)));
}

async function process(user: User, file: File) {
  unwatch();
  const url = URL.createObjectURL(file);
  app.innerHTML = `
    <div class="card">
      <img class="preview" src="${url}" alt="Receipt" />
      <p class="muted">Reading receipt…</p>
    </div>`;
  let result: Extraction;
  try {
    result = await extract(hybridModel, file).catch(async (err) => {
      // The SDK throws (instead of falling back) when the on-device model is present but fails.
      console.warn('On-device extraction failed, retrying in cloud:', err);
      return { ...(await extract(cloudModel, file)), retriedInCloud: true };
    });
  } catch (e) {
    app.innerHTML = `<div class="card"><p>Could not read the receipt: ${String(e).replace(/</g, '&lt;')}</p>
      <button id="back">Back</button></div>`;
    app.querySelector<HTMLButtonElement>('#back')!.onclick = () => renderHome(user);
    return;
  }
  renderReview(
    app,
    url,
    result,
    (receipt) => {
      // Not awaited: with the offline cache the write lands locally first and the list updates immediately.
      saveReceipt(user.uid, receipt, result);
      renderHome(user);
    },
    () => renderHome(user),
  );
}
