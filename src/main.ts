import { cloudModel, hybridModel } from './firebase';
import { extract, type Extraction } from './extract';
import { renderReview } from './views/review';

const app = document.querySelector<HTMLElement>('#app')!;

function renderCapture() {
  app.innerHTML = `
    <div class="card">
      <button class="big" id="scan">📷 Scan receipt</button>
      <p class="muted">Take a photo or pick an image. On desktop Chrome it is read on your device; otherwise in the cloud.</p>
      <input id="file" type="file" accept="image/*" capture="environment" hidden />
    </div>`;
  const file = app.querySelector<HTMLInputElement>('#file')!;
  app.querySelector<HTMLButtonElement>('#scan')!.onclick = () => {
    // Needs a user gesture; starts the model download on first use, a no-op on browsers without it.
    hybridModel.initializeDeviceModel().catch(() => {});
    file.click();
  };
  file.onchange = () => file.files?.[0] && process(file.files[0]);
}

async function process(file: File) {
  const url = URL.createObjectURL(file);
  app.innerHTML = `
    <div class="card">
      <img class="preview" src="${url}" alt="Receipt" />
      <p class="muted">Reading receipt…</p>
    </div>`;
  let result: Extraction;
  try {
    result = await extract(hybridModel, file).catch(async () =>
      // The SDK throws (instead of falling back) when the on-device model is present but fails.
      ({ ...(await extract(cloudModel, file)), retriedInCloud: true }),
    );
  } catch (e) {
    app.innerHTML = `<div class="card"><p>Could not read the receipt: ${String(e).replace(/</g, '&lt;')}</p>
      <button id="back">Try again</button></div>`;
    app.querySelector<HTMLButtonElement>('#back')!.onclick = renderCapture;
    return;
  }
  renderReview(app, url, result, renderCapture);
}

renderCapture();
