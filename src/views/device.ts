import { deviceStatus, hybridModel } from '../firebase';

export const privateMode = () => localStorage.getItem('privateMode') === '1';

/** Card on the home screen: on-device model state, the opt-in download and the Private mode toggle. */
export async function renderDevice(el: HTMLElement) {
  const status = await deviceStatus();
  if (status === 'unavailable') {
    el.innerHTML = `<p class="muted">☁️ On-device AI isn't available in this browser, so receipts are read in the cloud.
      Open this page in desktop Chrome to read receipts privately on your device.</p>`;
    return;
  }
  if (status === 'available') {
    el.innerHTML = `
      <div class="row">
        <span>🔒 On-device AI ready</span>
        <label class="toggle"><input type="checkbox" id="private" ${privateMode() ? 'checked' : ''} /> Private mode</label>
      </div>
      <p class="muted">Receipts are read on this device first and checked; only receipts that fail the checks go to the cloud.
        In Private mode photos never leave this device, and fields that fail checks are highlighted for you to fix.</p>`;
    el.querySelector<HTMLInputElement>('#private')!.onchange = (e) =>
      localStorage.setItem('privateMode', (e.target as HTMLInputElement).checked ? '1' : '0');
    return;
  }
  el.innerHTML = `
    <p>🔒 <b>Private mode:</b> read receipts on this device so photos never leave it. One-time download (~4 GB).</p>
    <p class="muted">Until then, receipts are processed in the cloud.</p>
    <button id="enable">${status === 'downloading' ? 'Show download progress' : 'Enable'}</button>
    <progress hidden max="1" value="0"></progress>`;
  el.querySelector<HTMLButtonElement>('#enable')!.onclick = async (e) => {
    const bar = el.querySelector('progress')!;
    (e.target as HTMLButtonElement).hidden = true;
    bar.hidden = false;
    await hybridModel.initializeDeviceModel((p) => (bar.value = p));
    renderDevice(el);
  };
}
