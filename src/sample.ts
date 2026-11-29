// A fictional Bulgarian receipt, photographed in the browser, for trying the app without a real receipt.
// Loaded on demand (the generator draws on canvases). Short and well lit, so on-device reading has a fair chance.
import { drawPaper, photograph, PHOTO_PRESETS, receipt, type Settings } from '../tools/receipt-core';

export async function sampleReceipt(): Promise<File> {
  const { text } = receipt('bg', 2 + Math.floor(Math.random() * 2), Math.random() < 0.5 ? 'cash' : 'card', Math.random, 0.4);
  const s = { ...PHOTO_PRESETS.good, items: 0 } as Settings;
  const { canvas } = photograph(drawPaper(text, s.fade), s, Math.floor(Math.random() * 2 ** 31));
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', s.quality / 100));
  return new File([blob], 'fictional-sample-receipt.jpg', { type: 'image/jpeg' });
}
