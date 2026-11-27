# Demo video script (≤ 3:00, English, public on YouTube)

**Before recording**
- Desktop Chrome with the flags on and the model downloaded (`chrome://on-device-internals` shows it ready).
- Signed in with a demo Google account (no personal email visible), with a client named e.g. `ПРИМЕР ЕООД` and a few
  saved receipts in the current month, so the summary isn't empty.
- 4–6 test receipts from `tools/receipt-maker.html` (fictional stores only), including:
  one short, clear receipt (reads on-device and passes), one with an unclear EIK (fails a check → cloud retry),
  and one very long receipt (goes straight to the cloud).
- Phone with the app installed, signed in to the same demo account.
- No real store names, logos or personal data on screen. Hide bookmarks and other tabs.
- After recording, write the real reading times you saw into the voice-over where it says *[N s]*.

| Time | On screen | Voice-over |
|---|---|---|
| 0:00–0:20 | Sign-in page | "Accountants in Bulgaria get piles of receipt photos from their clients every month, and every one has to be typed in: seller, tax ID, date, total, VAT. Sending clients' financial documents to a cloud OCR service isn't great either. This app reads them with hybrid AI: on your own computer first, in the cloud only when it has to." |
| 0:20–0:35 | Home: client picker, on-device card says "On-device AI ready" | "Everything is organised by client. This is desktop Chrome with Gemini Nano, through Firebase AI Logic's hybrid inference." |
| 0:35–1:05 | Scan the short receipt. Reading screen shows 🔒 Reading on your device. Review form opens, badge "🔒 Processed on-device · [N s]", no red fields | "The photo is read right here on the laptop, never uploaded. Nano reads the fields the VAT return needs. Then the app checks the result: the EIK checksum, the date, VAT can't be more than a sixth of the total. Everything passes, so this receipt never touched the cloud." Save. |
| 1:05–1:40 | Import photos: select 4–5 files. Progress bar runs. Open DevTools console briefly or point at the "retried" badge as results appear | "For a month's worth, I import a batch. Each photo is read on-device first. When a result fails a check, like this one where the EIK doesn't match its checksum, the app re-reads it in the cloud. That's the hybrid part: cheap and private by default, the cloud as a verified fallback. A very long receipt goes straight to the cloud." |
| 1:40–2:05 | List: a ⚠️ Needs review receipt at the top. Click it: red highlighted field, photo, fix the value, red disappears, Save | "Whatever still doesn't add up is flagged and shown first. I open it, compare with the photo, which stays in this browser only, fix the field, and the flag goes away." |
| 2:05–2:25 | Turn on Private mode, scan a receipt; it stays on-device even with a highlighted field | "For clients who insist, Private mode never sends a photo to the cloud. Failed checks are highlighted for me to fix by hand instead." |
| 2:25–2:40 | Monthly summary card: month picker, total, VAT, net | "The monthly summary per client gives the total, VAT and net for the VAT return." |
| 2:40–2:55 | Phone: installed app, scan a receipt, badge ☁️ Processed in cloud | "On a phone, which has no on-device model, the same app reads in the cloud. Handy for a quick snap." |
| 2:55–3:00 | Back to the laptop, home screen | "Built with Firebase AI Logic, Auth, Firestore, App Check and Hosting, all on the free plan." |
