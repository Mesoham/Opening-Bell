# Opening Bell — Shared Handoff (Codex & Antigravity)

Base source snapshot: `3a3a84188fb671b3639e4bc2839f4c2417b15f05`.
Active shared folder: `D:\Antigravity\Opening-Bell` (has its own Git repo; see `AGENTS.md` for shared conventions).

## Start on Windows
1. Open `D:\Antigravity\Opening-Bell` in Codex or Google Antigravity IDE.
2. With Node.js 22+ installed, run `npm run build`, `npm test`, and `npm run dev`.
3. Visit `http://localhost:3000`. Preview mode works without Google credentials and disables checkout.

## Where to work
- `index.html`: canonical dashboard HTML, CSS, and JavaScript. Edit this first; `npm run build` regenerates `public/index.html` and `dist/`.
- `server.mjs`: hosted worker routes, OAuth, market data, and server-side Pro checks. `api/` contains separate Vercel routes.
- `android/`: native WebView wrapper, bundled-page packaging (`package.mjs`), and Android build script (`build.sh`, requires Bash, Java 21, Android SDK 35, ECJ 3.38, and private signing keystore).
- `test.mjs`: regression checks. Build and run them after changing source.

## Completed since base snapshot
- Renamed the **Predict** button (`#verdictButton`) and dialog title (`#predictTitle`) to **What can be done** (and updated the close button `aria-label` to `Close what can be done`).
- Kept both choices: **Opening verdict** and **Long-term verdict**.
- Explicitly set `unlockLong.hidden = true` on dialog open (`openPrediction()`) and on `showOpening()` so **Go Pro** only appears after a signed-out or non-entitled viewer selects **Long-term verdict**. Server-side `/api/long-verdict` checks remain intact.
- Added HTML and runtime regression assertions in `test.mjs`.
- Verified `npm run build`, `npm test`, `node android/package.mjs`, and live browser check on `http://localhost:3000`. *(Signed APK rebuild still needs `android/build.sh` with the private keystore.)*
- Synced features observed on the live Codex site (`https://opening-bell-ist-7824.plushhazel16.chatgpt.site/`) that were missing from the original ZIP snapshot:
  - Added standalone **SIP calculator** view (`#sipCalc`) under **Tools** (between **Price alerts** and **Position size**), with **Investment (optional)** selector (`General SIP estimate`, `Mutual fund`, `Stock` with conditional scheme/stock inputs), **Monthly contribution (₹)** (default `5000`), **Years** (default `10`), **Assumed annual return (%)** (default `8`), **Calculate** button outputting **Projected value**, **Contributions**, and **Estimated gain / loss**, and **Import SIPs** shortcut.
  - Added **Import SIPs** action button in **My portfolio** and the **Import SIPs from a statement** importer (`Scheme,Monthly,Invested,Current` paste/CSV upload reusing `stage()` and `holding('SIP', ...)` validation).
  - Added regression tests in `test.mjs` (`SIP calculator and SIP statement import tests passed`), rebuilt `public/index.html` and `dist/server/index.js`, verified `node android/package.mjs`, and verified all flows live on `http://localhost:3000`.

## Next requested change
- **v1.0 code-level launch prep is complete** (see `LAUNCH_CHECKLIST.md` for full details).
- When back, configure external secrets/dashboards (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `RAZORPAY_*`, `PRO_ENTITLEMENTS` KV binding), review live billing policy text & market-data licensing, and rebuild the signed Android APK via `android/build.sh`.

## What does not move with the repo
Google sign-in and live Pro activation are not configured in this preview. Hosted environment variables, account/entitlement storage, browser-local user data, signing keystore, API keys, and chat history are excluded. Keep all secrets and Android signing files out of the repository and out of agent prompts. Before any live launch, verify market-data licensing, authentication, and billing.
