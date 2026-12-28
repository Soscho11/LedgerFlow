# LedgerFlow — Invoice, Proposal & Client Portal SaaS

A full-stack **React + TypeScript + Tailwind CSS + Node.js/Express + SQLite** micro-SaaS designed around a **commission / booking-fee monetization model** (`$0/month` software, earn a percentage + fixed fee on every paid invoice and booking deposit).

## Quick Start

```bash
npm run install:all
npm run dev
```

- **Frontend (Vite + React)**: http://localhost:5173
- **Backend (Express API + SQLite)**: http://localhost:4000

> Uses Node.js 22's built-in `node:sqlite` (`DatabaseSync`) — zero native compilation or external database setup required!

## Pre-Loaded Demo Accounts

| Role | Email | Password | What to explore |
| :--- | :--- | :--- | :--- |
| **Merchant (Studio)** | `alex@brightstudio.co` | `demo1234` | Dashboard, clients, proposals, invoices, payouts |
| **Platform Admin** | `admin@ledgerflow.io` | `admin1234` | Total GMV, commission revenue, live fee tiers, release payouts |

### Public Client Portal Links (no login required)
- **Open Invoice Checkout**: `/portal/inv-1006-demo`
- **E-Signable Proposal (with 30% Deposit)**: `/portal/prop-lumen-demo`

## Built-In Revenue Model

1. **Tiered Transaction Commissions** (stored live in SQLite `fee_tiers`):
   - **Starter**: `2.9% + $0.30` per paid invoice (`$0/mo`)
   - **Growth Studio**: `2.2% + $0.25` (`$10k+/mo` volume)
   - **Agency Scale**: `1.5% + $0.20` (`$50k+/mo` volume)
2. **Fee Payer Toggle**: Merchants choose whether the **client pays the processing fee** (gross-up formula so merchant nets 100%) or the **merchant absorbs the fee**.
3. **Server-Side Integrity**: All totals and platform commissions are calculated strictly on the backend in **integer cents** — checkout endpoints never trust client-submitted amounts.
4. **Live Admin Controls**: Platform admins can edit fee rates in real time and immediately release pending merchant payouts.

## Production Build

```bash
npm run build
NODE_ENV=production npm start
```

The Express server automatically serves the built React app from `client/dist` on port `4000`.

## Deploying Backend on Render & Frontend on Vercel

Both platforms are pre-configured via [`render.yaml`](render.yaml) and [`client/vercel.json`](client/vercel.json).

### 1. Push the project to GitHub
```bash
git init
git add .
git commit -m "Initial LedgerFlow release"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

### 2. Deploy Backend on Render
1. Go to [render.com](https://render.com) → **New** → **Blueprint** (or **Web Service**) and select your GitHub repo.
2. Render automatically reads `render.yaml`:
   - **Root Directory**: `server`
   - **Runtime**: Node `22.19.0` (required for built-in `node:sqlite`)
   - **Build Command**: `npm ci && npm run build`
   - **Start Command**: `npm start`
   - **Health Check**: `/api/health`
   - **Env Vars**: `NODE_ENV=production`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=lax`, `TRUST_PROXY=1`, auto-generated `JWT_SECRET`
3. Copy your deployed Render URL (e.g., `https://ledgerflow-api-xxxx.onrender.com`).

> **Persistence tip:** Render's free plan resets local SQLite files on redeploy/restart. Upgrade to Render Starter and uncomment the `disk` block in `render.yaml` (`DB_PATH=/var/data/ledgerflow.sqlite`) — or migrate to managed PostgreSQL before taking real customer payments.

### 3. Deploy Frontend on Vercel
1. Update the `/api/:path*` rewrite destination in `client/vercel.json` to match your exact Render backend URL (if different from `https://ledgerflow-api.onrender.com`).
2. Commit and push that change to GitHub.
3. Go to [vercel.com](https://vercel.com) → **Add New Project** → import your GitHub repo:
   - **Root Directory**: `client`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Deploy and copy your Vercel URL (e.g., `https://your-app.vercel.app`).
5. Back in Render → **Environment**, update `APP_URL` and `CORS_ORIGINS` to your exact Vercel URL (`https://your-app.vercel.app`) and redeploy once.

Because `client/vercel.json` proxies `/api/*` through Vercel, your `HttpOnly; SameSite=Lax` auth cookies stay **same-origin** (no third-party cookie blocking in Safari/Chrome).

## Enabling Real Stripe Connect Payments

Copy `.env.example` to `.env`, set `STRIPE_SECRET_KEY`, install `stripe` inside `server/`, and uncomment/wire the Stripe Checkout Session call in `server/src/stripe.ts` passing `payment_intent_data.application_fee_amount: req.platformFeeCents`.
