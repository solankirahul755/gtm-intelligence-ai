# GTM Intelligence AI

An interactive account-based go-to-market workspace for developer tools, AI infrastructure, and cloud startups. It combines ICP qualification, explainable lead scoring, company research, and outbound planning in one full-stack demo.

## What it does

- **ICP Builder:** define target industries, stages, company sizes, technologies, signals, and pain points; compare accounts against each profile.
- **Company Discovery:** search, filter, add, import, and manage accounts, with duplicate-domain checks and source-aware company dossiers.
- **Lead Scoring:** calculate a transparent 100-point score separately from its evidence-confidence score; adjust weights and rescore accounts.
- **Buyer Intelligence:** map role-based buyer personas and buying signals without inventing personal contact details.
- **Research Assistant:** ask company-specific questions using stored research context; use Gemini when configured or a clearly identified deterministic fallback.
- **Outbound Workspace:** create reviewable playbooks and campaigns, track draft status manually, and export reports/CSV.
- **Analytics:** review account, score, signal, and campaign metrics from the SQLite database.

The seeded workspace contains 10 public reference profiles and 32 explicitly labeled synthetic demo fixtures. Demo records are examples, not claims about those real companies. The app does not send emails or pretend to run live web search when a search provider is not configured.

## Stack

- Node.js 22.13+ (Node.js 24 recommended), TypeScript, Express, SQLite (`node:sqlite`)
- React 19, esbuild-wasm, Tailwind CSS 3, PostCSS
- Optional server-side Gemini integration using `@google/genai`

The frontend is bundled locally into `dist/`; it does not depend on the Tailwind CDN at runtime.

## Run on Windows

1. Install Node.js 22.13 or newer.
2. Open this folder in VS Code or File Explorer.
3. Double-click **`Start.bat`**. It builds the frontend, starts the server, and opens `http://localhost:3000` when the health endpoint is ready. Keep the terminal window open while using the app; press `Ctrl+C` there to stop the server.

For terminal use:

```powershell
npm install
npm run build
npm start
```

Then open `http://localhost:3000`.

## Gemini API (optional)

Create a local `.env` file next to `package.json` (do not put keys in frontend code or commit them):

```env
GEMINI_API_KEY="your-server-side-Gemini-key"
GTM_SESSION_SECRET="your-long-random-secret"
```

Copy `.env.example` to `.env` for the remaining optional settings. Restart the server after changing environment variables. Without a Gemini key, the app continues to work with its deterministic fallback. API keys are never sent to the browser.

## Demo access

- Click **Enter Demo Workspace** on the sign-in screen.
- Demo login: `demo@gtmintelligence.local` / `DemoGTM!2026`
- Analyst login: `analyst@gtmintelligence.local` / `AnalystGTM!2026`

The demo data is stored locally in `data/gtm_intelligence.db` by default. Override the database location with `DB_PATH` in `.env`.

## Quality checks

```powershell
npm run lint
npm test
npm run build
```

The API and domain tests exercise authentication, seeded records, ICP/score calculations, data entry, assistant fallback, playbooks, campaigns, analytics, CSV safety, and security helpers.

## Before hosting publicly

This repository is a portfolio/demo application, not a production multi-tenant CRM. Its demo login is intentionally public and accounts share the local workspace database. Before putting a hosted instance on the public internet, disable demo access, add tenant-level data isolation and production-grade authentication, configure HTTPS and a strong session secret, and use a managed persistent database and backups. Never use real customer data or publish `.env`.
