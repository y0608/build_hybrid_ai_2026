# Receipt Scanner for accountants

**Turn clients' Bulgarian receipt photos into VAT-ready numbers, read privately on your own computer.**

Live app: https://receipt-scanner-app-4f197.web.app · Built for #BuildHybridAI 2026 (Web / Chrome)

## The problem

Bookkeepers in Bulgaria receive a steady stream of receipt photos from their clients: by email, messaging apps, a USB stick at the end
of the month. Each receipt has to become a row: seller, EIK, date, total, VAT. Typing them in is slow, and sending clients'
financial documents to a cloud OCR service is something many clients (and GDPR) are uneasy about.

## What it does

- **Import a batch of photos** (or scan one with the phone camera). Each receipt is read, checked and saved; you can keep
  working while the batch runs.
- **Read on-device first.** In desktop Chrome, Gemini Nano reads the photo on your laptop; no cloud AI sees it.
- **Checked, not trusted.** Every result goes through Bulgarian-specific checks: the EIK checksum (and an EIK present on
  Bulgarian receipts), a real date no more than a year old, VAT between the 9 % and 20 % rates, a total above zero, each
  line's quantity × unit price matching its line total, the line items adding up to the total, and no total line read as
  a product.
- **Self-correcting.** A misread total is fixed when the other ways the receipt states it agree (see below), and the VAT is
  recomputed from the printed rate; corrected receipts get a **✎ Total corrected** badge and the reason.
  On-device results that still fail are re-read in the cloud. Receipts that still fail are flagged **⚠️ Needs review**, shown first,
  and the failing fields are highlighted in red in the review form.
- **Private mode.** Switch it on and photos never leave the computer, even when a check fails (you fix the highlighted fields
  by hand instead), and they aren't archived to your account either.
- **Clients and months.** Every receipt belongs to a client. The monthly summary shows the receipt count, total, VAT and net,
  which is what goes into the client's VAT return, how many receipts were read on-device vs in the cloud, and exports the
  month as CSV for Bulgarian Excel (`;` separator, decimal comma, UTF-8 with BOM so Cyrillic opens correctly).
- **Every receipt shows where it was read:** 🔒 on-device or ☁️ cloud, how long it took, and, when the cloud re-read it,
  which check the on-device result failed.
- **Installable** as an app (PWA). On a phone it is the same web app, reading in the cloud, handy for snapping a receipt on the go.

## How the hybrid inference works

All AI calls go through Firebase AI Logic's hybrid inference (`firebase/ai`, `getGenerativeModel` with an `InferenceMode`).
One JSON Schema drives structured output both on-device (`responseConstraint`) and in the cloud (`responseJsonSchema`).

```
photo ──► Private mode on? ──yes──► on-device only (ONLY_ON_DEVICE) ──► review, failing fields highlighted
              │no
              ▼
        very long receipt? ──yes──► cloud (ONLY_IN_CLOUD)
              │no
              ▼
        PREFER_ON_DEVICE ──► on-device result ──► checks pass? ──yes──► done (🔒)
              │                    │                    │no
              │ (no Gemini Nano:   │ (model threw)      ▼
              │  Android, Safari,  └─────────────► re-read in cloud (☁️ retried)
              │  other browsers)
              └──────────────────────────────────► cloud (☁️)
```

What we learned from testing Gemini Nano on real Bulgarian receipts, and what the design does about it:

- **Nano reads Bulgarian text well, but receipt photos poorly and slowly** (about 44 s for a long receipt on a CPU).
  So on-device results are never trusted blindly: the checks decide whether to escalate to the cloud.
- **Nano often takes the cash handed over ("В БРОЙ") as the total.** A receipt states its total several ways: the printed
  total, the sum of the line items, cash paid − change ("РЕСТО"), and VAT × 6 (at 20 %, VAT is a sixth of the gross).
  The value most of them agree on wins, and every correction is shown in the review form. The printed VAT rate is read
  too, so an impossible VAT (often the total or the change read into the VAT field) is recomputed from a confirmed total.
- **Dropped quantities.** "3.000 x 2.15 → 6.45" is sometimes read as 1 × 2.15 = 6.45; the quantity is recovered from
  line total ÷ unit price.
- **Nano reads a receipt column by column**: all the item names, then all the amounts, so amounts drift onto the wrong
  lines. The photo is cut into strips of a few printed lines each (grayscale, contrast boosted for faded thermal paper)
  before it goes to the on-device model. Measured against square tiles: totals 74 → 82 %, line items 44 → 50 %, and medium
  receipts read in 18 s instead of 38 s. (Splitting reading into transcribe-then-structure was tried and was worse.)
- **Bulgarian is not an officially supported on-device language.** The prompt is in English and declares `en`; the values
  are copied as printed in Cyrillic.

## Privacy

- On-device reading: no cloud AI sees the photo. A photo goes to the cloud model only when the on-device result fails a check
  (or the browser has no on-device model).
- **Private mode:** the photo never leaves the computer at all. Not to a cloud AI, not to your archive: it stays in the browser
  that scanned it (IndexedDB).
- **Photo archive:** outside Private mode, a compressed copy of each photo is kept with the receipt in Firestore, so you can
  re-check any receipt later from any device. Everything is stored under your account and readable only by you (security rules).
  (The free Spark plan has no Cloud Storage, so photos are compressed to fit Firestore's 1 MiB document limit and kept in a
  separate collection, so the receipt list never downloads them.)
- Firebase App Check (reCAPTCHA Enterprise) protects the AI and database endpoints from abuse.

## Try it (for judges)

1. Open https://receipt-scanner-app-4f197.web.app and sign in with any Google account.
2. Add a client (any name), then **Scan receipt** or **Import photos**. No Bulgarian receipt at hand? Click **Try a
   fictional sample receipt**: the app draws a made-up receipt photo in your browser and reads it like any other. Any
   browser works; without Gemini Nano the receipts are read in the cloud (☁️). The review screen and the monthly summary
   show where each receipt was read and why.
3. To see on-device reading (🔒), use **desktop Google Chrome** (Windows, macOS or Linux):
   1. Open `chrome://flags`, enable `#optimization-guide-on-device-model` (choose *Enabled BypassPerfRequirement*),
      `#prompt-api-for-gemini-nano` and `#prompt-api-for-gemini-nano-multimodal-input`, then restart Chrome.
   2. In the app, click **Enable** on the on-device card. Chrome downloads the model once (about 4 GB; needs ~22 GB free disk
      and either a GPU with more than 4 GB of video memory or 16 GB RAM). `chrome://on-device-internals` shows its status.
   3. When the card says **On-device AI ready**, scan a receipt. Turn on **Private mode** to keep every photo on the computer.

## How we test the reader

`tools/lab.mjs` generates a fixed set of 90 fictional receipt photos with known answers (Bulgarian and English; short,
medium and long; good, fair and very bad photos; cash and card), runs the app's own extraction code on them and scores every
field. Cloud results (`gemini-3.5-flash-lite`):

| Photo quality | EIK | Date | Total | VAT | All line items | Passed checks but a key field wrong |
|---|---|---|---|---|---|---|
| Good | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
| Fair | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
| Very bad | 47 % | 77 % | 87 % | 93 % | 57 % | 1 of 30 |

On very bad photos the checks do their job: most misreads (an EIK digit, a price) fail a check and are flagged for review
instead of being saved as correct.

On-device (Gemini Nano, 28 short and medium Bulgarian receipts, good and fair photos), after eight measured rounds of
prompt, image and check changes:

| | EIK | Date | Total | VAT | All line items | Pass every check | Wrong but passed | Time |
|---|---|---|---|---|---|---|---|---|
| First version | 43 % | 100 % | 89 % | 82 % | 39 % | 10 of 28 | 8 of 10 | ~13 s |
| Now | 100 % | 96 % | 96 % | 85 % | 48 % | 13 of 27 | 2 of 13 | ~15 s |

Nano reads the header well; on longer receipts it still loses track of which price belongs to which item. Those receipts
fail the item checks and are re-read in the cloud, so short receipts typically stay on-device and longer ones are verified
in the cloud. Run it with `node tools/lab.mjs generate`, then `node tools/lab.mjs run cloud`; on-device
runs happen in your own Chrome via `node tools/lab.mjs serve` (headless Chrome can't run Gemini Nano).

Test receipts: `tools/receipt-maker.html` (run `npm run dev` and open `/tools/receipt-maker.html`) generates fictional
Bulgarian receipts with a valid EIK on photo-like backgrounds. Please don't upload real receipts with personal data.

## Run it yourself

Everything runs on the free Firebase **Spark** plan: no billing account, no Cloud Functions, no Cloud Storage.

1. Create a Firebase project (Spark) and a Web app. Enable **AI Logic** (Gemini Developer API), **Authentication → Google**,
   and **Firestore**.
2. Create a **Fraud Defense (reCAPTCHA Enterprise)** website key in Google Cloud console → Security → Fraud Defense, add your
   Hosting domains and `localhost`, and register it in **App Check** for the web app. Details and gotchas:
   [`docs/cloud-setup.md`](docs/cloud-setup.md).
3. Copy `.env.example` to `.env.local` and fill in the web app config and the reCAPTCHA key ID.
4. `npm install`, then `npm run dev`. On localhost, App Check prints a debug token in the browser console: register it in
   Firebase console → App Check → Manage debug tokens.
5. Deploy: `npm run build && firebase deploy --only hosting,firestore:rules` (set your project in `.firebaserc`).

## Built with

- [Firebase](https://firebase.google.com/) JS SDK 13: AI Logic hybrid inference (Gemini Nano in Chrome + `gemini-3.5-flash-lite`
  in the cloud), Authentication, Firestore (offline cache), App Check, Hosting
- [Vite](https://vite.dev/) + TypeScript, no UI framework
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Workbox) for the installable app
- [Firebase Agent Skills](https://github.com/firebase/agent-skills) in our coding agent during development. The security-rules
  auditor skill reviewed our owner-only Firestore rules. It found that the on-device/cloud source field could be changed after a
  receipt was saved, and that some fields had no size limits. We fixed both and tested the rules in the Firestore emulator. The
  AI Logic skill's App Check guidance was our checklist for the production setup (reCAPTCHA Enterprise, no debug tokens in the
  build) before we switched on enforcement.

## Roadmap

- VAT purchase ledger export (дневник за покупките) with the 20 % / 9 % split, and import formats for Bulgarian
  accounting software.
- Firm workspaces shared by several accountants; clients uploading photos straight into their folder.
- Projects or cost centres within a client.

## License

[Apache-2.0](LICENSE)
