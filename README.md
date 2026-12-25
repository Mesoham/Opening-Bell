# Opening Bell v1.0

- **Live Website:** https://opening-bell-one.vercel.app
- **Android APK (latest release):** https://github.com/Mesoham/Opening-Bell/releases/latest/download/Opening-Bell.apk

Run npm run build and npm test with Node 22+. Use vercel dev for local serverless routes. The separate Sites preview serves the chart worker with checkout disabled.
The public Yahoo Finance endpoint is best effort. Obtain licensed quotes and review applicable financial research rules before paid distribution. Signals are illustrative and unvalidated.
For Vercel test checkout set RAZORPAY_KEY_ID (test only), RAZORPAY_KEY_SECRET, MONTHLY_PLAN, QUARTERLY_PLAN and ANNUAL_PLAN in server settings. Use dedicated test plans matching the sample ₹249/month, ₹649/quarter and ₹1,999/year. WELCOME_OFFER_ID must reference a 25% first-invoice test offer. Eligibility and paid access are previews only. No live mode, accounts or paid entitlements. Before launch add persistent customer and subscription records, authenticated checkout, webhook reconciliation, cancellation, rate limiting and access control. Confirm commercial hosting eligibility.

## Exchange dashboard
Run npm run build, npm test and npm run dev for a local dashboard on port 3000. The dev server uses the preview worker with checkout disabled. The canonical HTML includes the UI, scripts and directories. The build copies it into the worker and Vercel output.
The matched directory uses NSE EQUITY_L.csv and Dhan api-scrip-master-detailed.csv, joining equity series by exact ISIN. 2,549 matches were available at build time. Refresh the directory after identifier changes. Vendor coverage can differ.
Yahoo snapshots and the public streaming endpoint have no latency guarantee. A Dhan account with market data entitlements can subscribe to ticker packets in Data & settings. Streaming tokens are used for the Dhan WebSocket session. My portfolio accepts a separate one-time token for a direct holdings request. Neither token is saved. Browser restrictions may block the holdings request. Manual entry and CSV imports work offline in the APK. Holdings stay in local storage and are not encrypted by the app. Only use a trusted device. Use dedicated market-data credentials. The five-minute reports and matching closes always use historical bars. Alerts run in the active tab and can miss events. No orders are sent.

## Android preview 1.1
Android 8.0 or later with current Android System WebView. The package bundles a snapshot of the dashboard, so future website changes require an APK update. The installed app keeps separate on-device preferences. It requests internet access for price data. CSV files use Android's document picker. Checkout is disabled. Personal data licences and market data restrictions still apply. No background price monitoring is provided.

From the project root, run npm run build and npm test. To reproduce the Android build, set SDK_TOOLS to the Android build-tools 35 directory, ANDROID_JAR to the Android 35 platform android.jar and ECJ to the Eclipse compiler 3.38 jar. Use Java 21, Node 22+, zip, Bash and keytool. Set BELL_KEYSTORE outside the repository and supply BELL_PASSWORD securely. Run bash android/build.sh /absolute/path/Opening-Bell.apk. Keep the signing key private and backed up to allow updates. A fresh key cannot upgrade an earlier installation. This source archive intentionally excludes signing credentials.

## Sign-in and onboarding
The private preview runs locally without an Opening Bell account when all three Google settings are absent. Keep it private. To enable Google-only authentication on the Sites worker, create a Google OAuth web client with this exact authorized redirect URI:

    https://opening-bell-ist-7824.plushhazel16.chatgpt.site/auth/callback

Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and SESSION_SECRET together in the production environment. Store both secrets as secrets. Use a random SESSION_SECRET of at least 32 bytes. Register test accounts with Google if the OAuth client is in testing. Verify the callback, session cookies, login cancellation and sign-out through the private host before inviting users. The private site's own access controls remain separate. Account identity uses the openid scope only. The worker requests no Gmail or broker scopes. Changing SESSION_SECRET changes the storage namespace and invalidates sessions.

Holdings, alerts and watchlists are browser-local, not synced or encrypted. Preview records remain in a separate namespace when enabling Google. Sign-out clears the browser session cookie, not locally saved records. Keep a backup before clearing browser storage. Standalone HTML, Android 1.5 and the static preview do not implement Google account sessions. Android needs a separate native authentication integration. No trades are submitted.
