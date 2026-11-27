import type { GenerativeModel } from 'firebase/ai';
import { cloudModel, deviceModel, hybridModel } from './firebase';
import { extract, PROMPT } from './extract';

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const out = $('#out');
const log = (label: string, value: unknown) =>
  (out.textContent = `${label}\n${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n\n` + out.textContent);

const LM = (self as any).LanguageModel;
$('#status').textContent = LM ? await LM.availability({ expectedInputs: [{ type: 'image' }, { type: 'text', languages: ['en'] }] }) : 'no LanguageModel API';

async function timed(label: string, fn: () => Promise<unknown>) {
  const t = performance.now();
  log(`${label} started…`, '');
  try {
    const value = await fn();
    log(`${label} (${Math.round(performance.now() - t)} ms)`, value);
  } catch (e) {
    log(`${label} FAILED`, String(e));
  }
}

$('#init').onclick = () =>
  timed('init', async () => {
    await hybridModel.initializeDeviceModel((p) => ($('#status').textContent = `downloading ${Math.round(p * 100)}%`));
    return ($('#status').textContent = await LM?.availability());
  });

$('#text').onclick = () =>
  timed('text test', async () => {
    const r = await hybridModel.generateContent(
      PROMPT.replace('this Bulgarian fiscal receipt', 'this Bulgarian fiscal receipt text') + '\n\n' +
        'МАГАЗИН ПРИМЕР ЕООД\nЕИК 123456786\nХЛЯБ ДОБРУДЖА 1 x 1.25\nКИСЕЛО МЛЯКО 2 x 0.89\nОБЩА СУМА EUR 3.03\nДДС Б = 20.00% 0.51\nВ БРОЙ 5.00\n12.11.2026',
    );
    return { source: r.response.inferenceSource, text: r.response.text() };
  });

const models: Record<string, GenerativeModel> = { hybrid: hybridModel, device: deviceModel, cloud: cloudModel };
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
  btn.onclick = () => {
    const file = ($('#file') as HTMLInputElement).files?.[0];
    if (!file) return log('error', 'pick a receipt image first');
    timed(`${btn.dataset.mode}: ${file.name}`, () => extract(models[btn.dataset.mode!], file, btn.dataset.mode !== 'cloud'));
  };
});
