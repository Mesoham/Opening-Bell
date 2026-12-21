# Opening Bell — Shared Agent Guidelines (Codex & Antigravity)

## Project root & commands
- **Working directory:** `D:\Antigravity\Opening-Bell` (dedicated Git repo, separate from parent `D:\Antigravity`).
- **Node.js:** 22+ (tested on Node 24).
- **Commands:**
  - `npm run build` — copies `index.html` into `public/index.html` and bundles `server.mjs` + `index.html` into `dist/server/index.js`.
  - `npm test` — runs regression checks in `test.mjs`.
  - `npm run dev` — starts local preview server on `http://localhost:3000` (checkout disabled, Google sign-in disabled when env vars are unset).

## Where to edit
- `index.html` — canonical dashboard HTML, CSS, and JavaScript. Edit this first, then run `npm run build` so `public/index.html` and `dist/server/index.js` stay in sync.
- `server.mjs` — hosted worker routes, OAuth, market data, and server-side Pro access checks (keep `/api/long-verdict` checks intact).
- `api/` — separate Vercel serverless routes.
- `android/` — native WebView wrapper and `package.mjs` / `build.sh` packaging scripts (`package.mjs` reads `index.html` directly).
- `test.mjs` — regression checks; update and run after changes.

## Collaboration rules (Codex + Antigravity)
- Do not edit the same file simultaneously in both tools. Pull/check `git status` before starting a task, and commit with a clear message after completing and verifying a task.
- Update `HANDOFF.md` when handing off an unfinished task or noting what should happen next.
- Never commit secrets, API keys, `.env*`, or Android signing keystores (`*.keystore`, `*.jks`, `*.apk`).
