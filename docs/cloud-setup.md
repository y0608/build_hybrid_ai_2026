# What lives in the consoles (not in the repo)

All free tier, no billing account. Never add billing or upgrade to Blaze.

**Firebase console**, project `receipt-scanner-app-4f197` (Spark plan)
- **Web app** "Receipt Scanner": config values go in `.env.local` (see `.env.example`).
- **AI Logic**: Gemini Developer API (not Vertex).
- **Authentication**: Google provider enabled.
- **Firestore**: `(default)` database, Standard edition, `eur3`. Rules are deployed from `firestore.rules`.
- **Hosting**: https://receipt-scanner-app-4f197.web.app, deployed with `firebase deploy --only hosting`.
- **App Check**: web app registered with the **Fraud Defense (reCAPTCHA Enterprise)** provider, using the site key below, TTL 1 h, risk Medium (0.5).
  - Debug tokens (one per browser profile) are registered under ⋮ → Manage debug tokens. They are printed in the DevTools console on localhost. Never commit them. Register one for Chrome (on-device testing) and one for Brave (cloud fallback testing).
  - Brave Shields can block the reCAPTCHA frame on the hosted site. If App Check fails there, turn Shields off for the site.
  - Enforce: not switched on yet. Turn it on for AI Logic and Firestore before submitting.

**Google Cloud console → Security → Fraud Defense**
- Key `receipt-scanner-web` (Website): `6Lc-1zQuAAAAAMR0kDvKRIe1lHwoh9WpFqFGWme3` (a public key ID, also in `.env.local`).
- Domains: `receipt-scanner-app-4f197.web.app`, `receipt-scanner-app-4f197.firebaseapp.com`, `localhost`.
- Essentials tier: 10,000 assessments/month free. Past that, requests are refused (429); nothing is charged.
- Ignore the "add a billing account" banners and the "verify the response token" backend steps. The App Check SDK handles verification.

**Gotchas**
- reCAPTCHA v3 is closed to new App Check registrations (Nov 2026). Use Fraud Defense.
- The project is owned by the CLI's Google account. Use that account in the Cloud console, or it shows "You need additional access".
- On-device AI only works in Google Chrome (not Brave) with these flags: `#optimization-guide-on-device-model` (BypassPerfRequirement), `#prompt-api-for-gemini-nano`, `#prompt-api-for-gemini-nano-multimodal-input`.
- `firebase init` is not needed: `firebase.json` and `.firebaserc` are in the repo.
