# Minex

Telegram Mini App — deposit MN, mine daily Gram, withdraw to TON wallet.

## Features

- **Daily Mining** — earn Gram based on MN balance (0.04 Gram per 100 MN/day)
- **Auto Deposit** — unique memo per user, blockchain monitoring
- **Auto Withdraw** — Gram sent to connected wallet
- **Referrals** — 50 MN signup bonus + 5% of referral daily mining
- **Promo Codes** — admin & user-created codes
- **Tasks** — complete tasks for rewards
- **Mandatory Channels** — subscribe before access
- **Admin Panel** — stats, channels, promos, tasks, settings

## Setup

```bash
npm run install:all
cp backend/.env.example backend/.env  # edit with your values
npm run build
npm start
```

Set `WEBAPP_URL` to your public HTTPS URL for Telegram webhook.

## Bot

- @Minexnbot
- Menu button: **Open Minex**

---

Built with [BrainDaemon](https://braindaemon.com)
