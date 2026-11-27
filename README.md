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
- **Read on-device first.** In desktop Chrome, Gemini Nano reads the photo on your laptop. The photo is never uploaded.
- **Checked, not trusted.** Every result goes through Bulgarian-specific checks: the EIK checksum, a real date,
  VAT no more than 20 % of the net amount, a total above zero, and line items adding up to the total (when read).
  On-device results that fail are re-read in the cloud. Receipts that still fail are flagged **⚠️ Needs review**, shown first,
  and the failing fields are highlighted in red in the review form.
- **Private mode.** Switch it on and photos never leave the computer, even when a check fails: you fix the highlighted fields
  by hand instead.
- **Clients and months.** Every receipt belongs to a client. The monthly summary shows the receipt count, total, VAT and net,
  which is what goes into the client's VAT return.
- **Every receipt shows where it was read:** 🔒 on-device or ☁️ cloud (with "retried" when the cloud re-read it), and how long it took.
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
- **The on-device model reads only the header fields** (store, EIK, date, total, VAT, payment): exactly what the VAT return
  needs. Writing out every line item in Cyrillic was most of the on-device time. The cloud model also reads line items.
- **Tall receipts are cut into near-square tiles** before they go to the on-device model, with grayscale and contrast
  boosted for faded thermal paper, so the vision encoder doesn't squeeze the text into an unreadable strip.
- **Bulgarian is not an officially supported on-device language.** The prompt is in English and declares `en`; the values
  are copied as printed in Cyrillic.

## Privacy

- On-device reading: the photo stays on the computer. In Private mode this is guaranteed for every receipt.
- Receipt photos are never uploaded anywhere. They stay in the browser that scanned them (IndexedDB), so you can open a
  receipt later and compare it with the photo.
- Only the extracted numbers are stored in Firestore, under your account, readable only by you (security rules).
- Firebase App Check (reCAPTCHA Enterprise) protects the AI and database endpoints from abuse.

## Try it (for judges)

1. Open https://receipt-scanner-app-4f197.web.app and sign in with any Google account.
2. Add a client (any name), then **Scan receipt** or **Import photos**. Any browser works; without Gemini Nano the receipts
   are read in the cloud (☁️).
3. To see on-device reading (🔒), use **desktop Google Chrome** (Windows, macOS or Linux):
   1. Open `chrome://flags`, enable `#optimization-guide-on-device-model` (choose *Enabled BypassPerfRequirement*),
      `#prompt-api-for-gemini-nano` and `#prompt-api-for-gemini-nano-multimodal-input`, then restart Chrome.
   2. In the app, click **Enable** on the on-device card. Chrome downloads the model once (about 4 GB; needs ~22 GB free disk
      and either a GPU with more than 4 GB of video memory or 16 GB RAM). `chrome://on-device-internals` shows its status.
   3. When the card says **On-device AI ready**, scan a receipt. Turn on **Private mode** to keep every photo on the computer.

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

## Roadmap

- VAT purchase ledger export (дневник за покупките) with the 20 % / 9 % split, and CSV export for accounting software.
- Firm workspaces shared by several accountants; clients uploading photos straight into their folder.
- Projects or cost centres within a client.

## License

[Apache-2.0](LICENSE)
