# Opening Bell v1.0 — Pre-Launch Checklist

Everything that can be built, hardened, and tested without external credentials is complete in `D:\Antigravity\Opening-Bell`. When you're back, complete the external dashboard steps below to go live.

## 1. Completed & verified in code
- **Google Sign-In (`server.mjs`):**
  - Authorization Code + PKCE (`S256`) flow with `openid` scope only.
  - Constant-time `state` and session HMAC verification.
  - Handles user cancellation (`error=access_denied` → `/?login=cancelled`) with friendly UI messaging.
  - Proper cookie parsing (handles `=` in values) and `POST`-only same-origin `/auth/logout`.
  - `__Host-ob-` + `Secure` + `HttpOnly` + `SameSite=Lax` on HTTPS; HTTP-safe cookies for local dev testing.
- **Payments, Free vs Pro & Webhooks (`server.mjs`, `api/billing.js`, `api/webhook.js`):**
  - Plans: Monthly (`₹249`), Quarterly (`₹649`), Annual (`₹1,999`), plus one-time 25% welcome offer enforcement server-side (`welcomeOfferUsed`).
  - `POST /api/billing`: authenticated subscription creation, constant-time HMAC payment verification, cross-account protection, and end-of-cycle cancellation (`cancel_at_cycle_end: 1`).
  - `POST /api/billing/webhook`: HMAC-SHA256 webhook verification handling `activated`, `charged`, `cancelled`, `halted`, `expired`, and `completed`.
  - `GET /api/me`: live account + Pro entitlement status synced into the UI (`#pay` modal, active plan banner, cancel button, and `Allocation review & SIP planner · Pro` auto-unlock).
  - `GET /api/long-verdict`: server-side entitlement check (returns `403` for Free, expired, or halted accounts).
  - Supports both `test` mode (`rzp_test_...`) and gated `live` mode (`rzp_live_...` + `BILLING_MODE=live`).
- **Pre-launch security & polish:**
  - Security headers (`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` on HTTPS).
  - Rate limiting on `/auth/google` and `/api/billing`.
  - `/api/health` readiness endpoint (boolean flags only, never leaks secrets).
  - `/robots.txt`, `/favicon.ico` (`204`), inline SVG favicon, meta description, Open Graph tags, and `theme-color`.
  - `dev.mjs` forwards full HTTP method/headers/body/multiple `Set-Cookie` headers and loads `.env.local` + local `.data/entitlements.json` KV store.
  - `vercel.json` rewrites and security headers configured; `api/health.js`, `api/me.js`, `api/long-verdict.js`, `api/webhook.js` added.
  - `.env.example` template added (`.env*` and `.data/` are gitignored).
- **Features synced from live Codex preview:**
  - **Predict → What can be done** rename (with `Go Pro` hidden until **Long-term verdict** is selected).
  - Standalone **SIP calculator** under **Tools** and **Import SIPs** statement importer in **My portfolio**.

## 2. Steps for you to finish before going live
1. **Google Cloud Console (OAuth):**
   - Create an OAuth 2.0 Web Client and add your exact redirect URI: `https://<your-domain>/auth/callback`.
   - Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and a random 32+ byte `SESSION_SECRET` in your host's environment variables.
2. **Razorpay Dashboard:**
   - Start in **Test Mode** first. Create recurring plans matching `₹249/month`, `₹649/quarter`, and `₹1,999/year`, plus an optional 25% first-invoice offer.
   - Add a webhook pointing to `https://<your-domain>/api/billing/webhook` subscribed to `subscription.activated`, `subscription.charged`, `subscription.cancelled`, `subscription.halted`, `subscription.expired`, `subscription.completed`.
   - Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `MONTHLY_PLAN`, `QUARTERLY_PLAN`, `ANNUAL_PLAN`, and `WELCOME_OFFER_ID`.
   - When ready for real payments, switch to `rzp_live_` keys AND set `BILLING_MODE=live`.
3. **Persistent entitlement storage:**
   - On Cloudflare Workers / Sites, bind a KV namespace as `PRO_ENTITLEMENTS`.
   - Check `GET /api/health` on your deployed host to verify every flag is `true`.
4. **Legal & licensing review:**
   - Update the Privacy Policy / Cancellation & Refund text in `index.html` to reflect final live billing terms, refund windows, and support turnaround before turning on `BILLING_MODE=live`.
   - Confirm commercial market-data licensing (public Yahoo Finance endpoints have no SLA or commercial redistribution licence).
5. **Android APK rebuild (when ready):**
   - Run `bash android/build.sh /absolute/path/Opening-Bell.apk` with Java 21, Android SDK 35, ECJ 3.38, and your private signing keystore (kept outside this repo).
