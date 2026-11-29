// Fictional receipt maker page: sliders over the generator in receipt-core.ts.
import {
  drawPaper as corePaper, ITEMS, photograph, PHOTO_PRESETS, receipt, SLIDERS, SURFACES, type Lang, type Payment, type Settings,
} from './receipt-core';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const int = (n: number) => Math.floor(Math.random() * n);

const settings = (): Settings => {
  const s = { surface: $<HTMLSelectElement>('#surface').value } as Settings;
  for (const id of SLIDERS) s[id] = $<HTMLInputElement>(`#${id}`).valueAsNumber;
  return s;
};

// --- Rendering lives in receipt-core.ts; this page only keeps state and shows the result.
const paper = document.createElement('canvas');
const out = document.createElement('canvas');
let text: string[] = [];
let seed = int(2 ** 31);
let blob: Blob | null = null;

const drawPaper = (fade: number) => corePaper(text, fade, paper);

function render() {
  const s = settings();
  const { width: W } = photograph(paper, s, seed, out);
  out.toBlob(
    (b) => {
      blob = b!;
      const img = $<HTMLImageElement>('#preview');
      URL.revokeObjectURL(img.src);
      img.src = URL.createObjectURL(blob);
      img.style.width = `${Math.round(W)}px`; // low resolution shows as upscaled, like a zoomed-in bad photo
      $('#stats').textContent = `${out.width} × ${out.height} px · ${Math.round(blob.size / 1024)} KB JPEG`;
    },
    'image/jpeg',
    s.quality / 100,
  );
}

let queued = false;
const schedule = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    render();
  });
};

function showValues() {
  const s = settings();
  for (const id of SLIDERS) {
    const v = s[id];
    $(`#${id}-v`).textContent =
      id === 'res' || id === 'quality' || id === 'light' || id === 'noise' || id === 'fade' ? `${v}%`
      : id === 'tilt' ? `${v}°`
      : id === 'blur' || id === 'motion' ? `${v} px`
      : String(v);
  }
  const plain = s.surface === 'none';
  $<HTMLInputElement>('#tilt').disabled = $<HTMLInputElement>('#skew').disabled = plain;
}

function newReceipt() {
  const lang = $<HTMLSelectElement>('#lang').value as Lang;
  const items = $<HTMLInputElement>('#items');
  items.max = String(ITEMS[lang].length);
  const res = receipt(lang, items.valueAsNumber, $<HTMLSelectElement>('#pay').value as Payment);
  text = res.text;
  $('#truth').textContent = JSON.stringify(res.truth, null, 2);
  showValues();
  drawPaper(settings().fade);
  schedule();
}

function applyPreset(name: string) {
  for (const [k, v] of Object.entries(PHOTO_PRESETS[name])) ($(`#${k}`) as HTMLInputElement).value = String(v);
  seed = int(2 ** 31);
  showValues();
  drawPaper(settings().fade);
  schedule();
}

$<HTMLSelectElement>('#surface').append(...SURFACES.map((x, i) => new Option(x.name, String(i))));
for (const id of ['lang', 'items', 'pay']) $(`#${id}`).oninput = newReceipt;
for (const id of ['blur', 'motion', 'noise', 'light', 'tilt', 'skew', 'res', 'quality', 'surface']) {
  $(`#${id}`).oninput = () => {
    showValues();
    schedule();
  };
}
$('#fade').oninput = () => {
  showValues();
  drawPaper(settings().fade);
  schedule();
};
document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => (b.onclick = () => applyPreset(b.dataset.preset!)));
$('#again').onclick = newReceipt;
$('#scene').onclick = () => {
  seed = int(2 ** 31);
  schedule();
};
$('#download').onclick = () => {
  const a = document.createElement('a');
  a.download = `receipt-${$<HTMLSelectElement>('#lang').value}-${Date.now()}.jpg`;
  a.href = URL.createObjectURL(blob!);
  a.click();
  URL.revokeObjectURL(a.href);
};
$('#copy').onclick = async () => {
  await navigator.clipboard.writeText($('#truth').textContent!);
  $('#copy').textContent = 'Copied';
  setTimeout(() => ($('#copy').textContent = 'Copy'), 1200);
};
newReceipt();
