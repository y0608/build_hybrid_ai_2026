// Dev-only: screenshots of tools/preview.html at desktop and phone width.  node tools/shots.mjs OUTDIR
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5399, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
for (const [w, h, tag] of [[1280, 900, 'desktop'], [390, 844, 'phone']]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  for (const view of ['landing', 'home', 'review', 'empty', 'noclient']) {
    await page.goto(`http://localhost:5399/tools/preview.html?view=${view}`);
    await page.waitForFunction(() => document.title === 'preview ready');
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/${view}-${tag}.png`, fullPage: true });
  }
}
await browser.close();
await server.close();
console.log('saved to', out);
