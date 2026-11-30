# Devpost submission text

Instructions for whoever fills in the form: copy each value below into the Devpost field named in bold, exactly as written.
The project story is everything from "Inspiration" down to the end of this file, pasted into the story field with its
headings. Save as a draft; do not submit.

**Project name:** Receipt Scanner

**Elevator pitch / tagline:** Reads Bulgarian receipt photos on-device in Chrome with Gemini Nano, checks every number, and asks
the cloud only when a check fails.

**Built with (tags):** firebase, firebase-ai-logic, gemini-nano, gemini, chrome, firestore, firebase-authentication,
firebase-hosting, firebase-app-check, recaptcha-enterprise, typescript, vite, pwa, workbox

**Try it out links:**
- https://receipt-scanner-app-4f197.web.app
- https://github.com/y0608/build_hybrid_ai_2026

**Video demo link:** https://youtu.be/GbLDeOvjaDI

**Platform:** Web

**Prize category:** Best Web/Chrome App

**Testing instructions:** Open https://receipt-scanner-app-4f197.web.app and sign in with any Google account. On-device reading
needs desktop Chrome with the flags listed in the README; any other browser reads in the cloud.

**Thumbnail:** `docs/thumbnail.png`

**Image gallery** (upload in this order, from `docs/gallery/`, with these captions):
1. `1-landing.png`: Landing page: built for accountants who get piles of receipt photos from clients.
2. `2-reading-on-device.png`: Reading a receipt on the laptop with Gemini Nano. The photo stays on the computer.
3. `3-read-on-device-review.png`: Read on-device and every check passed, so no cloud AI saw the photo.
4. `4-cloud-re-read-after-failed-check.png`: The on-device result failed a check, so it was re-read in the cloud. The app says why.
5. `5-private-mode-flagged-field.png`: Private mode keeps the on-device result and flags the failed check for a manual fix.
6. `6-monthly-summary.png`: Monthly summary per client: total, VAT, net, and how many receipts were read on-device vs in the cloud.
7. `7-test-results.png`: Measured on 90 fictional test receipts: cloud and on-device accuracy, field by field.

---

## Inspiration

Bookkeepers in Bulgaria spend the start of every month typing in their clients' receipt photos: seller, EIK, date, total, VAT.
OCR services exist, but they mean uploading clients' financial documents to someone else's cloud. With Gemini Nano in Chrome,
the reading can happen on the accountant's own computer, with the cloud only as a verified fallback.

## What it does

Receipt Scanner turns batches of Bulgarian fiscal receipt photos into VAT-ready numbers, organised by client and month.
- Import many photos at once (or scan one with a phone camera). Each is read, checked and saved in the background.
- In desktop Chrome, Gemini Nano reads the photo on-device; no cloud AI sees it unless a check fails.
- Every result is checked: EIK checksum, a valid recent date, VAT between the 9 % and 20 % rates, total above zero,
  quantity × unit price per line, line items adding up. A misread total or VAT is corrected when the receipt's other
  figures agree, and the correction is shown.
  Failing on-device results are re-read in the cloud; receipts that still fail are flagged for review with the failing
  fields highlighted.
- Private mode never sends a photo to the cloud: failing fields are highlighted for manual correction instead.
- A monthly summary per client (receipt count, total, VAT, net, on-device vs cloud) with CSV export for Bulgarian Excel.
- Every receipt keeps its photo, so the accountant can open it later and double-check against the original.
- Every receipt shows whether it was read on-device or in the cloud, how long it took, and why it was re-read in the cloud.

## How we built it

- **Firebase AI Logic hybrid inference** (`firebase/ai`): three models from one config: `PREFER_ON_DEVICE` for the normal path,
  `ONLY_ON_DEVICE` for Private mode, `ONLY_IN_CLOUD` for verified retries and very long receipts. One JSON Schema drives
  structured output on both sides (`responseConstraint` on-device, `responseJsonSchema` in the cloud, `gemini-3.5-flash-lite`).
- **Validation-driven fallback:** the SDK only falls back when the on-device model is unavailable. We added the other half:
  if Nano throws or its answer fails the domain checks, the app re-reads the photo in the cloud and records `retriedInCloud` with the reason, shown to the user.
- **Firebase Authentication** (Google), **Firestore** with the offline cache and owner-only security rules,
  **App Check** with reCAPTCHA Enterprise, **Firebase Hosting**. All on the free Spark plan.
- Vite + TypeScript without a framework; vite-plugin-pwa makes it installable.
- **Firebase Agent Skills.** We used Firebase's Agent Skills in our coding agent during development. The security-rules auditor
  skill reviewed our owner-only Firestore rules. It found that the on-device/cloud source field could be changed after a receipt
  was saved, and that some fields had no size limits. We fixed both and tested the rules in the Firestore emulator. The AI Logic
  skill's App Check guidance was our checklist for the production setup (reCAPTCHA Enterprise, no debug tokens in the build)
  before we switched on enforcement.

## Challenges we ran into

- **Gemini Nano reads Bulgarian text well but receipt photos poorly.** Our first test: the total right, the VAT, date and EIK
  wrong, item names invented, about 44 s on a CPU. We tried local OCR (Tesseract) to feed Nano text instead; thermal-paper
  photos were too noisy. So we designed for it: on-device results are verified, not trusted.
- **The cash handed over is not the total.** In testing, Nano often took "В БРОЙ" (the €10 note the customer handed over)
  as the total. A receipt states its total four ways (printed total, sum of the items, cash paid − change, VAT × 6 at 20 %),
  so the app takes a vote: replayed on our test set, it fixed 8 of 10 wrong totals and broke none.
- **Results.** Over eight measured rounds, on-device totals went to 96 %, VAT to 85 % and EIK from 43 % to 100 %, while
  results that wrongly pass every check fell from 8 of 10 to 2 of 13.
- **Measure, don't guess.** We built a test lab: 90 generated fictional receipts with known answers (two languages, three
  lengths, three photo qualities), scored field by field for the cloud and on-device. Every prompt change was measured
  against it; some "improvements" made things worse and were reverted.
- **Nano reads column by column.** Transcripts showed it reads all item names, then all amounts, so prices drift onto the
  wrong items. Cutting the photo into strips of a few printed lines fixed part of it: totals 74 → 82 %, line items
  44 → 50 %, and medium receipts twice as fast. A transcribe-then-structure pipeline was tried and was worse.
- **Bulgarian isn't an officially supported on-device language.** We declare English, prompt in English and ask for values
  copied exactly as printed.
- reCAPTCHA v3 closed to new App Check registrations during the hackathon; we moved to Fraud Defense (reCAPTCHA Enterprise)
  on its free tier.

## Accomplishments we're proud of

- The fallback is decided by domain knowledge (Bulgarian EIK checksum, VAT ceilings), not just availability.
- Private mode gives a real guarantee: photos never leave the computer, and the app is honest about what it couldn't verify.
- Every receipt keeps its photo for re-checking later, on the free plan, without Cloud Storage.
- A complete product on the free plan: clients, batch import, review queue, monthly summary, installable.

## What we learned

On-device models are good enough to be the first pass when you can check their work. Cheap, domain-specific checks
(a checksum, a VAT ceiling) turned an unreliable small model into a useful one, and told us exactly when the cloud was worth it.

## What's next

VAT purchase ledger export (дневник за покупките) with the 20 % / 9 % split, import formats for accounting software, firm workspaces shared by several
accountants, and clients uploading photos straight into their folder.

## Built during the hackathon

Everything in the repository was built from Nov 23, 2026: the app, the spike page, the fictional receipt generator and the
test lab.
Open-source libraries used: Firebase JS SDK, Vite, TypeScript, vite-plugin-pwa (Workbox).
