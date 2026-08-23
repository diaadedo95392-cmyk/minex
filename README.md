# Minex

Telegram Mini App — deposit MN, mine daily Gram, withdraw to TON wallet.

## Features

- **Daily Mining** — earn Gram based on MN balance
- **Auto Deposit** — unique memo per user, blockchain monitoring
- **Auto Withdraw** — Gram sent to connected wallet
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
