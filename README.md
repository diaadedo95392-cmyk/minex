# Minex

Telegram Mini App — deposit MN, mine daily Gram, withdraw to TON wallet.

## Features

- **Daily Mining** — earn Gram based on MN balance
- **Auto Deposit** — unique memo per user, blockchain monitoring
- **Auto Withdraw** — Gram sent manually by admin (Telegram alert with wallet + amount)
- **Referrals** — signup bonus + % of referral daily mining
- **Promo Codes** — admin & user-created codes
- **Tasks** — complete tasks for rewards
- **Mandatory Channels** — subscribe before access
- **Admin Panel** — stats, channels, promos, tasks, Adsgram toggle
- **Adsgram** — rewarded ads on mining & task claims (admin on/off)

## Setup

```bash
npm run install:all
cp backend/.env.example backend/.env   # fill in your values
npm run build
npm start
```

### Required environment variables

| Variable | Description |
|----------|-------------|
| `BOT_TOKEN` | From @BotFather |
| `ADMIN_TELEGRAM_ID` | Your Telegram user ID |
| `WEBAPP_URL` | Public HTTPS URL of the app |
| `WEBHOOK_SECRET` | Random string for webhook verification |
| `DEPOSIT_ADDRESS` | TON deposit address |
| `WALLET_MNEMONIC` | Hot wallet mnemonic (keep secret!) |

Set `WEBAPP_URL` in BotFather → Mini App URL and configure webhook via server start.

## Deploy on Vercel

1. Import the GitHub repo on [vercel.com](https://vercel.com) (or `npx vercel --prod`)
   - **Root Directory:** leave as `./` (repo root) — do **not** set `backend`
   - **Node.js version:** 22.x (set in Vercel project settings if needed)
   - Vercel reads `vercel.json` (single Express function + static frontend + daily cron)
2. Add **Environment Variables** (Production):

| Variable | Value |
|----------|--------|
| `BOT_TOKEN` | From @BotFather |
| `ADMIN_TELEGRAM_ID` | Your Telegram ID |
| `WEBAPP_URL` | `https://your-project.vercel.app` |
| `WEBHOOK_SECRET` | Random string |
| `CRON_SECRET` | Random string (Vercel Cron auth) |
| `DEPOSIT_ADDRESS` | TON deposit address |
| `WALLET_MNEMONIC` | Hot wallet mnemonic |
| `TON_RPC` | `https://toncenter.com/api/v2/jsonRPC` |
| `TON_API_KEY` | Free key from @toncenter on Telegram — **required for withdrawals** |

**Withdrawals on current deploy:** If new Git deploys are blocked, set `TON_RPC` to  
`https://toncenter.com/api/v2/jsonRPC?api_key=YOUR_KEY` then **Redeploy** a Ready build.
| `DEPOSIT_RATE_MN` | `1000` |
| `MIN_WITHDRAW_GRAM` | `0.001` |
| `REFERRAL_BONUS_MN` | `5` |
| `REFERRAL_PERCENT` | `5` |
| `DAILY_MINE_GRAM_PER_1000_MN` | `0.04` |
| `NEWS_CHANNEL_URL` | `https://t.me/Minexaa` |
| `WITHDRAW_NOTIFY_CHANNEL` | `minexpaymint` — bot posts withdrawal done message when admin approves |
| `BLOB_READ_WRITE_TOKEN` | **Required for persistence** — auto-added when you create/connect a Blob store. On Vercel you can also use **Connect to Project** (`BLOB_STORE_ID` + OIDC). Check `/api/health` → `cloud.backed` must be `true`. |
| `BOT_USERNAME` | `Minexnbot` (optional, for referral link validation) |

3. After first deploy, set `WEBAPP_URL` to your Vercel URL and **redeploy**
4. Open the app as admin → call **GET `/api/setup`** once (or send `/start` to bot) to register webhook
5. Update BotFather Mini App URL + Adsgram Web App URL to the Vercel domain

**If updates do not appear on `minex-4qya.vercel.app`:** Git pushes may deploy other Vercel projects (`minexbbot`, etc.) but not your production app. In [Vercel Dashboard](https://vercel.com) open project **`minex-4qya`** → **Deployments** → **Create Deployment** from branch `main` (or **Redeploy** only if the commit hash is new). Then check **`GET /api/health`** — `version` should match `package.json` (currently **1.0.3**).

**Note:** Vercel uses ephemeral `/tmp` by default. **You must set `BLOB_READ_WRITE_TOKEN` in Production** (not only Preview) so balances persist across deploys. Steps: Vercel → Storage → Blob → Connect to Project → copy token → Settings → Environment Variables → Production → paste → **Redeploy**. The app loads SQLite from Blob on cold start and keeps an automatic backup copy. Without Blob, data resets on every redeploy. Check **`GET /api/health`** after deploy — `cloud.restored` should be `true` once users exist. On Vercel Hobby, deposits are checked **once daily** via Cron.

## Deploy on Render (free — when Vercel hits 100 deploys/day)

Use this if Vercel shows **“try again in 24 hours”**. Render is separate — no Vercel limit.

1. Open [Render Dashboard](https://dashboard.render.com) → **New** → **Blueprint**
2. Connect GitHub repo **minex** → Render reads `render.yaml`
3. After create, open service **minex** → **Environment** → paste **all** variables from Vercel project **minex-4qya** (especially `BOT_TOKEN`, `BLOB_READ_WRITE_TOKEN` or Blob OIDC vars, `WEBHOOK_SECRET`, wallet keys)
4. Set `WEBAPP_URL` to your Render URL, e.g. `https://minex.onrender.com`
5. **Manual Deploy** → wait until **Live**
6. Check `https://YOUR-RENDER-URL.onrender.com/api/health` → `version` **1.0.4**, `cloud.backed` **true**
7. BotFather → Mini App URL = Render URL; send `/start` to bot or open `/api/setup` as admin
8. Optional: point Telegram users to Render URL until Vercel limit resets

Deposits poll every **30s** on Render (no Vercel Cron needed).

## Security

- Telegram `initData` HMAC validation on all API routes
- Webhook protected with `WEBHOOK_SECRET`
- Rate limiting on auth, withdraw, promo, webhook
- SQLite transactions for mining, promos, withdrawals, deposits
- CORS locked to `WEBAPP_URL`
- No spoofable `x-telegram-id` header

**Important:** Never commit `backend/.env`. Rotate `BOT_TOKEN` and wallet mnemonic if exposed.

## Bot

- @Minexnbot
- Direct link: `https://t.me/Minexnbot/minex`

---

Built with [BrainDaemon](https://braindaemon.com)
