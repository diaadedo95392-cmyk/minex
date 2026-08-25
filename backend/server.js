import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { join, dirname } from 'path';
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { randomBytes } from 'crypto';
import {
  getOrCreateUser,
  getUser,
  MIN_USER_PROMO_MN,
  MIN_USER_PROMO_USES,
  getReferrals,
  getReferralStats,
  claimDailyMine,
  startMining,
  dailyMineReward,
  createUserPromo,
  createAdminPromo,
  usePromo,
  getUserPromos,
  getAllPromos,
  deletePromo,
  requestWithdraw,
  completeWithdraw,
  failWithdraw,
  getPendingWithdrawals,
  getWithdrawal,
  getStats,
  getChannels,
  addChannel,
  deleteChannel,
  getTasks,
  getTasksForUser,
  getAllTasks,
  addTask,
  deleteTask,
  getTask,
  completeTask,
  getDeposits,
  setWallet,
  setLanguage,
  isUserBanned,
  banUser,
  unbanUser,
  adjustBalance,
  searchUsers,
  getAllUsers,
  getAllWithdrawals,
  sanitizeAdminUser,
  getSetting,
  setSetting,
  initDatabase
} from './db.js';
import { getPersistStatus, flushDbSync } from './dbPersist.js';
import { discoverBlobEnv } from './blobEnv.js';
import {
  getUserIdFromInitData,
  getReferrerFromInitData,
  getUserProfileFromInitData
} from './auth.js';
import {
  isValidPromoCode,
  normalizePromoCode,
  parsePositiveAmount,
  isValidTonAddress,
  normalizeTonWalletAddress,
  buildUserReferralLink,
  isUserReferralLink,
  isPastedTaskLink,
  sanitizeBroadcastText
} from './validate.js';
import {
  initTon,
  getWalletBalance,
  wallet
} from './ton.js';
import {
  initBot,
  processUpdate,
  notifyDeposit,
  notifyWithdraw,
  notifyWithdrawPending,
  notifyWithdrawChannel,
  notifyAdminWithdrawRequest,
  broadcast,
  checkChannelMembership,
  normalizeWebAppUrl,
  getWebhookInfo
} from './bot.js';
import { startDepositMonitor, setDepositNotifier, checkDeposits } from './depositMonitor.js';

const APP_VERSION = '1.0.4';

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendDist = join(__dirname, '../frontend/dist');
const app = express();
const PORT = process.env.PORT || 3001;
const ADMIN_ID = String(process.env.ADMIN_TELEGRAM_ID || '');

app.set('trust proxy', 1);

const allowedWebApp = () => normalizeWebAppUrl(process.env.WEBAPP_URL) || '';

app.use(cors({
  origin(origin, callback) {
    const allowed = allowedWebApp();
    if (!origin || !allowed || origin.replace(/\/$/, '') === allowed) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  methods: ['GET', 'POST', 'DELETE'],
  allowedHeaders: ['Content-Type', 'x-telegram-init-data']
}));
app.use(express.json({ limit: '32kb' }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false
});
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60 });
const withdrawLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10 });
const promoLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 30 });
const webhookLimiter = rateLimit({ windowMs: 60 * 1000, max: 120 });

app.use('/api/', apiLimiter);

let appReady = false;
let botConfigured = false;

function getManifestBase() {
  return normalizeWebAppUrl(process.env.WEBAPP_URL) || '';
}

function writeTonConnectManifest(baseUrl) {
  const base = normalizeWebAppUrl(baseUrl);
  if (!base) return;
  const manifest = {
    url: base,
    name: 'Minex',
    iconUrl: `${base}/tonconnect-icon.png`,
    termsOfUseUrl: base,
    privacyPolicyUrl: base
  };
  try {
    writeFileSync(join(frontendDist, 'tonconnect-manifest.json'), JSON.stringify(manifest, null, 2));
  } catch {
    // read-only filesystem on some serverless cold starts
  }
}

async function ensureBotConfigured() {
  if (botConfigured) return;
  const webAppUrl = normalizeWebAppUrl(process.env.WEBAPP_URL);
  if (!webAppUrl) throw new Error('WEBAPP_URL is not set');
  writeTonConnectManifest(webAppUrl);
  await initBot(webAppUrl);
  botConfigured = true;
}

export async function initializeApp() {
  if (appReady) return;
  discoverBlobEnv();
  try {
    await initDatabase();
  } catch (e) {
    console.error('Database init error:', e);
    throw e;
  }
  loadPersistedSettings();
  if (!process.env.WEBHOOK_SECRET) {
    const saved = getSetting('webhook_secret', '');
    if (saved) process.env.WEBHOOK_SECRET = saved;
    else if (!process.env.VERCEL) ensureWebhookSecret();
  }
  try {
    await initTon();
  } catch (e) {
    console.error('TON init error:', e.message);
  }
  setDepositNotifier(notifyDeposit);
  if (!process.env.VERCEL) startDepositMonitor();
  if (process.env.WEBAPP_URL) {
    try {
      await ensureBotConfigured();
    } catch (e) {
      console.error('Bot init error:', e.message);
    }
  }
  appReady = true;
}

app.get('/api/health', async (_, res) => {
  try {
    await initializeApp();
    const persist = getPersistStatus();
    let webhookUrl = '';
    if (botConfigured && process.env.BOT_TOKEN) {
      try {
        const info = await getWebhookInfo();
        webhookUrl = info?.url || '';
      } catch {}
    }
    res.json({
      ok: true,
      version: APP_VERSION,
      commit: process.env.VERCEL_GIT_COMMIT_SHA || 'local',
      users: persist.users,
      bot: {
        configured: botConfigured,
        hasToken: !!process.env.BOT_TOKEN,
        hasWebAppUrl: !!normalizeWebAppUrl(process.env.WEBAPP_URL),
        hasWebhookSecret: !!process.env.WEBHOOK_SECRET,
        webAppUrl: normalizeWebAppUrl(process.env.WEBAPP_URL) || '',
        webhookUrl
      },
      cloud: {
        backed: persist.hasBlobToken,
        mode: persist.blobMode,
        restored: persist.sessionLoadedFromCloud,
        blobExists: persist.cloudBlobExists,
        syncReady: persist.blobSyncAllowed,
        lastSyncAt: persist.lastSyncAt || 0,
        syncError: persist.lastSyncError || ''
      }
    });
  } catch (e) {
    console.error('Health init error:', e.message);
    res.status(503).json({ ok: false, error: 'starting' });
  }
});

if (process.env.VERCEL) {
  app.use(async (req, res, next) => {
    try {
      await initializeApp();
      next();
    } catch (e) {
      console.error('Init error:', e.message);
      res.status(503).json({ error: 'Service starting, try again' });
    }
  });
  app.use((req, res, next) => {
    const save = () => flushDbSync().catch(() => {});
    res.on('finish', save);
    res.on('close', save);
    next();
  });
}

function requireAuth(req, res, next) {
  const initData = req.headers['x-telegram-init-data'] || req.body?.initData;
  const id = getUserIdFromInitData(initData);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  req.telegramId = id;
  req.initData = initData;
  next();
}

function requireAuthActive(req, res, next) {
  requireAuth(req, res, () => {
    if (isUserBanned(req.telegramId)) {
      return res.status(403).json({ error: 'Account banned', code: 'banned' });
    }
    next();
  });
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (!ADMIN_ID || !isAdmin(req.telegramId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  });
}

function isAdmin(id) {
  return ADMIN_ID && String(id) === ADMIN_ID;
}

function safeErr(e, fallback = 'Server error') {
  console.error(e);
  return process.env.NODE_ENV === 'production' ? fallback : e.message;
}

function cfg(key, envKey, fallback) {
  const fromDb = getSetting(key, '');
  if (fromDb !== '') return Number(fromDb);
  return Number(process.env[envKey] ?? fallback);
}

function persistSetting(key, value) {
  if (value === undefined || value === null || value === '') return;
  setSetting(key, String(value));
}

function loadPersistedSettings() {
  const pairs = [
    ['deposit_rate_mn', 'DEPOSIT_RATE_MN'],
    ['min_withdraw_gram', 'MIN_WITHDRAW_GRAM'],
    ['daily_mine_rate', 'DAILY_MINE_GRAM_PER_1000_MN'],
    ['referral_bonus_mn', 'REFERRAL_BONUS_MN'],
    ['referral_percent', 'REFERRAL_PERCENT']
  ];
  for (const [dbKey, envKey] of pairs) {
    const v = getSetting(dbKey, '');
    if (v !== '') process.env[envKey] = v;
  }
}

function ensureWebhookSecret() {
  if (!process.env.WEBHOOK_SECRET) {
    process.env.WEBHOOK_SECRET = randomBytes(32).toString('hex');
    setSetting('webhook_secret', process.env.WEBHOOK_SECRET);
    console.warn('Generated WEBHOOK_SECRET — save it in .env for production');
  }
}

app.post('/api/webhook', webhookLimiter, async (req, res) => {
  const secret = process.env.WEBHOOK_SECRET;
  if (secret && req.headers['x-telegram-bot-api-secret-token'] !== secret) {
    return res.status(403).end();
  }
  try {
    await processUpdate(req.body);
    res.json({ ok: true });
  } catch (e) {
    console.error('Webhook error:', e.message);
    res.status(500).json({ error: 'Webhook failed' });
  }
});

app.post('/api/auth', authLimiter, requireAuth, (req, res) => {
  if (isUserBanned(req.telegramId)) {
    return res.status(403).json({ error: 'Account banned', code: 'banned' });
  }

  const profile = getUserProfileFromInitData(req.initData);
  const existing = getUser(req.telegramId);
  const referrerId = existing ? null : getReferrerFromInitData(req.initData);

  const user = getOrCreateUser(req.telegramId, {
    username: profile?.username,
    first_name: profile?.firstName,
    referrer_id: referrerId
  });

  res.json({
    user: sanitizeUser(user),
    isAdmin: isAdmin(req.telegramId),
    settings: getPublicSettings()
  });
});

app.post('/api/settings/language', requireAuthActive, (req, res) => {
  const { language } = req.body;
  const result = setLanguage(req.telegramId, language);
  if (result.error) return res.status(400).json(result);
  const user = getUser(req.telegramId);
  res.json({ user: sanitizeUser(user) });
});

function getPublicSettings() {
  return {
    depositAddress: process.env.DEPOSIT_ADDRESS,
    depositRateMn: cfg('deposit_rate_mn', 'DEPOSIT_RATE_MN', 1000),
    minWithdrawGram: cfg('min_withdraw_gram', 'MIN_WITHDRAW_GRAM', 0.001),
    dailyMineRate: cfg('daily_mine_rate', 'DAILY_MINE_GRAM_PER_1000_MN', 0.04),
    dailyMinePerMn: 1000,
    referralBonus: cfg('referral_bonus_mn', 'REFERRAL_BONUS_MN', 5),
    referralPercent: cfg('referral_percent', 'REFERRAL_PERCENT', 5),
    minPromoMn: MIN_USER_PROMO_MN,
    minPromoUses: MIN_USER_PROMO_USES,
    botUsername: 'Minexnbot',
    adsgramEnabled: getSetting('adsgram_enabled', '0') === '1',
    adsgramBlockId: '44132'
  };
}

function sanitizeUser(u) {
  if (!u) return null;
  const walletAddress = u.wallet_address
    ? (normalizeTonWalletAddress(u.wallet_address) || u.wallet_address)
    : null;
  return {
    telegramId: u.telegram_id,
    username: u.username,
    firstName: u.first_name,
    mnBalance: u.mn_balance,
    gramBalance: u.gram_balance,
    walletAddress,
    depositMemo: u.deposit_memo,
    lastMineAt: u.last_mine_at,
    mineStartedAt: u.mine_started_at || 0,
    nextCollectAt:
      (u.mine_started_at || 0) > (u.last_mine_at || 0)
        ? (u.mine_started_at || 0) + 86400
        : 0,
    referrerId: u.referrer_id,
    language: u.language || 'en',
    banned: u.banned === 1,
    dailyReward: dailyMineReward(u.mn_balance)
  };
}

app.get('/api/user', requireAuth, (req, res) => {
  const user = getUser(req.telegramId);
  if (!user) return res.status(404).json({ error: 'Not found' });
  res.json({ user: sanitizeUser(user), isAdmin: isAdmin(req.telegramId), settings: getPublicSettings() });
});

app.post('/api/mine/start', requireAuthActive, async (req, res) => {
  const channels = getChannels();
  for (const ch of channels) {
    const target = ch.username || ch.url;
    if (!target) continue;
    const ok = await checkChannelMembership(req.telegramId, target);
    if (!ok) {
      return res.status(403).json({
        error: 'Subscribe to all required channels first, then verify',
        code: 'not_subscribed'
      });
    }
  }
  const result = startMining(req.telegramId);
  if (result.error) return res.status(400).json(result);
  const user = getUser(req.telegramId);
  res.json({ ...result, user: sanitizeUser(user) });
});

app.post('/api/mine', requireAuthActive, async (req, res) => {
  const channels = getChannels();
  for (const ch of channels) {
    const target = ch.username || ch.url;
    if (!target) continue;
    const ok = await checkChannelMembership(req.telegramId, target);
    if (!ok) {
      return res.status(403).json({
        error: 'Subscribe to all required channels first, then verify',
        code: 'not_subscribed'
      });
    }
  }
  const result = claimDailyMine(req.telegramId);
  if (result.error) return res.status(400).json(result);
  const user = getUser(req.telegramId);
  res.json({ ...result, user: sanitizeUser(user) });
});

app.post('/api/wallet/connect', requireAuthActive, (req, res) => {
  const { address } = req.body;
  const normalized = normalizeTonWalletAddress(address);
  if (!normalized || !isValidTonAddress(normalized)) {
    return res.status(400).json({ error: 'Invalid TON wallet address — use a mainnet UQ/EQ address' });
  }
  setWallet(req.telegramId, normalized);
  const user = getUser(req.telegramId);
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/wallet/disconnect', requireAuthActive, (req, res) => {
  setWallet(req.telegramId, null);
  const user = getUser(req.telegramId);
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/withdraw', withdrawLimiter, requireAuthActive, async (req, res) => {
  const amount = parsePositiveAmount(req.body?.amount);
  if (!amount) return res.status(400).json({ error: 'Invalid amount' });

  const result = requestWithdraw(req.telegramId, amount);
  if (result.error) return res.status(400).json(result);

  const user = getUser(req.telegramId);
  try {
    await notifyWithdrawPending(req.telegramId, result.amount);
    await notifyAdminWithdrawRequest({
      userId: req.telegramId,
      username: user?.username,
      firstName: user?.first_name,
      amount: result.amount,
      wallet: result.wallet,
      requestId: result.id
    });
  } catch (e) {
    console.error('Withdraw notify error:', e.message);
  }

  const updated = getUser(req.telegramId);
  res.json({ success: true, pending: true, user: sanitizeUser(updated) });
});

app.get('/api/referrals', requireAuthActive, (req, res) => {
  const refs = getReferrals(req.telegramId);
  const stats = getReferralStats(req.telegramId);
  res.json({
    referrals: refs.map(r => ({
      telegramId: r.telegram_id,
      username: r.username,
      firstName: r.first_name,
      mnBalance: r.mn_balance
    })),
    stats,
    link: `https://t.me/Minexnbot?start=ref${req.telegramId}`
  });
});

app.post('/api/promo/use', promoLimiter, requireAuthActive, (req, res) => {
  const { code } = req.body;
  if (!isValidPromoCode(code)) return res.status(400).json({ error: 'Invalid promo code' });
  const result = usePromo(req.telegramId, normalizePromoCode(code));
  if (result.error) return res.status(400).json(result);
  const user = getUser(req.telegramId);
  res.json({ ...result, user: sanitizeUser(user) });
});

app.post('/api/promo/create', requireAuthActive, (req, res) => {
  const { code, rewardMn, maxUses } = req.body;
  if (!isValidPromoCode(code)) return res.status(400).json({ error: 'Invalid promo code' });
  const mn = Number(rewardMn);
  const uses = Number(maxUses);
  if (!Number.isFinite(mn) || !Number.isFinite(uses)) {
    return res.status(400).json({ error: 'Missing fields' });
  }
  const result = createUserPromo(req.telegramId, normalizePromoCode(code), mn, uses);
  if (result.error) return res.status(400).json(result);
  const user = getUser(req.telegramId);
  const promos = getUserPromos(req.telegramId);
  res.json({ ...result, user: sanitizeUser(user), promos });
});

app.get('/api/promo/my', requireAuthActive, (req, res) => {
  res.json({ promos: getUserPromos(req.telegramId) });
});

app.get('/api/tasks', requireAuthActive, (req, res) => {
  res.json({ tasks: getTasksForUser(req.telegramId) });
});

app.post('/api/tasks/complete', requireAuthActive, async (req, res) => {
  const taskId = Number(req.body?.taskId);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    return res.status(400).json({ error: 'Invalid task' });
  }
  const task = getTask(taskId);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const verifyTypes = ['channel', 'group'];
  if (task.verify && verifyTypes.includes(task.type)) {
    const chat = task.chat_id || task.url;
    if (!chat) return res.status(400).json({ error: 'Task misconfigured' });
    const ok = await checkChannelMembership(req.telegramId, chat);
    if (!ok) {
      return res.status(400).json({
        error: 'Not verified — join the channel/group then press Verify again',
        code: 'not_joined'
      });
    }
  }

  // Bot tasks: Telegram getChatMember does not work for bots — never membership-check bots.
  // When verify is on, user pastes any link (referral tasks or open-bot tasks).
  if (task.type === 'bot' && Number(task.verify)) {
    const refLink = String(req.body?.refLink || '').trim();
    if (!refLink) {
      return res.status(400).json({
        error: 'Paste a link in the field, then press Verify',
        code: 'ref_required'
      });
    }
    if (!isPastedTaskLink(refLink)) {
      return res.status(400).json({
        error: 'Paste a valid link',
        code: 'ref_invalid'
      });
    }
  }

  const result = completeTask(req.telegramId, taskId);
  if (result.error) return res.status(400).json(result);
  const user = getUser(req.telegramId);
  res.json({ ...result, user: sanitizeUser(user) });
});

app.get('/api/channels', requireAuthActive, async (req, res) => {
  const channels = getChannels();
  const checks = await Promise.all(
    channels.map(async ch => ({
      ...ch,
      subscribed: await checkChannelMembership(req.telegramId, ch.username)
    }))
  );
  const allSubscribed = checks.length === 0 || checks.every(c => c.subscribed);
  res.json({ channels: checks, allSubscribed });
});

// Admin routes
app.get('/api/admin/stats', requireAdmin, async (req, res) => {
  const stats = getStats();
  const hotBalance = await getWalletBalance();
  res.json({ stats, hotBalance, settings: getPublicSettings() });
});

app.post('/api/admin/broadcast', requireAdmin, async (req, res) => {
  const text = sanitizeBroadcastText(req.body?.text);
  if (!text) return res.status(400).json({ error: 'Invalid broadcast text' });
  const { db } = await import('./db.js');
  const users = db.prepare('SELECT telegram_id FROM users WHERE banned = 0').all();
  await broadcast(text, users.map(u => u.telegram_id));
  res.json({ sent: users.length });
});

app.get('/api/admin/channels', requireAdmin, (req, res) => {
  res.json({ channels: getChannels() });
});

app.post('/api/admin/channels', requireAdmin, (req, res) => {
  const { title, username, url } = req.body;
  if (!title || !url) return res.status(400).json({ error: 'Title and URL required' });
  addChannel(title, username, url);
  res.json({ channels: getChannels() });
});

app.delete('/api/admin/channels/:id', requireAdmin, (req, res) => {
  deleteChannel(req.params.id);
  res.json({ channels: getChannels() });
});

app.get('/api/admin/promos', requireAdmin, (req, res) => {
  res.json({ promos: getAllPromos() });
});

app.post('/api/admin/promos', requireAdmin, (req, res) => {
  const { code, rewardMn, rewardGram, maxUses } = req.body;
  if (!isValidPromoCode(code)) return res.status(400).json({ error: 'Invalid promo code' });
  const uses = Number(maxUses);
  if (!Number.isFinite(uses) || uses <= 0) return res.status(400).json({ error: 'Invalid max uses' });
  const result = createAdminPromo(
    normalizePromoCode(code),
    Number(rewardMn || 0),
    Number(rewardGram || 0),
    uses
  );
  if (result.error) return res.status(400).json(result);
  res.json({ promos: getAllPromos() });
});

app.delete('/api/admin/promos/:id', requireAdmin, (req, res) => {
  deletePromo(req.params.id);
  res.json({ promos: getAllPromos() });
});

app.get('/api/admin/tasks', requireAdmin, (req, res) => {
  res.json({ tasks: getAllTasks() });
});

app.post('/api/admin/tasks', requireAdmin, (req, res) => {
  const { title, description, rewardMn, rewardGram, type, url, chatId, verify, verifyReferral } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required' });
  addTask(
    title,
    description,
    Number(rewardMn || 0),
    Number(rewardGram || 0),
    type || 'link',
    url || '',
    chatId || '',
    verify,
    verifyReferral
  );
  res.json({ tasks: getAllTasks() });
});

app.delete('/api/admin/tasks/:id', requireAdmin, (req, res) => {
  deleteTask(req.params.id);
  res.json({ tasks: getAllTasks() });
});

app.get('/api/admin/deposits', requireAdmin, (req, res) => {
  res.json({ deposits: getDeposits() });
});

app.get('/api/admin/withdrawals', requireAdmin, (req, res) => {
  const withdrawals = getAllWithdrawals().map(w => ({
    ...w,
    wallet: normalizeTonWalletAddress(w.wallet) || w.wallet
  }));
  res.json({ withdrawals });
});

app.post('/api/admin/withdrawals/:id/complete', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const w = getWithdrawal(id);
  if (!w || w.status !== 'pending') return res.status(400).json({ error: 'Invalid or already processed' });
  const txHash = String(req.body?.txHash || 'manual').trim() || 'manual';
  completeWithdraw(id, txHash, 'completed');
  const user = getUser(w.user_id);
  let notifyError = '';
  try {
    await notifyWithdraw(w.user_id, w.amount_gram, true);
    await notifyWithdrawChannel({
      userId: w.user_id,
      username: user?.username,
      firstName: user?.first_name,
      amount: w.amount_gram,
      wallet: w.wallet,
      requestId: id
    });
  } catch (e) {
    notifyError = e.message;
    console.error('Withdraw complete notify error:', notifyError);
  }
  res.json({ ok: true, notifyError, withdrawals: getAllWithdrawals() });
});

app.post('/api/admin/withdrawals/:id/reject', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const w = getWithdrawal(id);
  if (!w || w.status !== 'pending') return res.status(400).json({ error: 'Invalid or already processed' });
  failWithdraw(id);
  try {
    await notifyWithdraw(w.user_id, w.amount_gram, false, 'Rejected — balance refunded');
  } catch (e) {
    console.error('Withdraw reject notify error:', e.message);
  }
  res.json({ ok: true, withdrawals: getAllWithdrawals() });
});

app.get('/api/admin/users', requireAdmin, (req, res) => {
  const q = req.query.q || '';
  const users = q ? searchUsers(q, 100) : getAllUsers(100);
  res.json({ users: users.map(sanitizeAdminUser) });
});

app.post('/api/admin/users/ban', requireAdmin, (req, res) => {
  const { telegramId } = req.body;
  if (!telegramId) return res.status(400).json({ error: 'telegramId required' });
  banUser(telegramId);
  res.json({ success: true, user: sanitizeAdminUser(getUser(telegramId)) });
});

app.post('/api/admin/users/unban', requireAdmin, (req, res) => {
  const { telegramId } = req.body;
  if (!telegramId) return res.status(400).json({ error: 'telegramId required' });
  unbanUser(telegramId);
  res.json({ success: true, user: sanitizeAdminUser(getUser(telegramId)) });
});

app.post('/api/admin/users/balance', requireAdmin, (req, res) => {
  const { telegramId, mnDelta, gramDelta } = req.body;
  const result = adjustBalance(telegramId, mnDelta, gramDelta);
  if (result.error) return res.status(400).json(result);
  res.json({ success: true, user: sanitizeAdminUser(getUser(telegramId)) });
});

app.post('/api/admin/settings', requireAdmin, (req, res) => {
  const { depositRateMn, minWithdrawGram, dailyMineRate, referralBonus, referralPercent } = req.body;
  if (depositRateMn) {
    persistSetting('deposit_rate_mn', depositRateMn);
    process.env.DEPOSIT_RATE_MN = String(depositRateMn);
  }
  if (minWithdrawGram) {
    persistSetting('min_withdraw_gram', minWithdrawGram);
    process.env.MIN_WITHDRAW_GRAM = String(minWithdrawGram);
  }
  if (dailyMineRate) {
    persistSetting('daily_mine_rate', dailyMineRate);
    process.env.DAILY_MINE_GRAM_PER_1000_MN = String(dailyMineRate);
  }
  if (referralBonus) {
    persistSetting('referral_bonus_mn', referralBonus);
    process.env.REFERRAL_BONUS_MN = String(referralBonus);
  }
  if (referralPercent) {
    persistSetting('referral_percent', referralPercent);
    process.env.REFERRAL_PERCENT = String(referralPercent);
  }
  res.json({ settings: getPublicSettings() });
});

app.post('/api/admin/adsgram', requireAdmin, (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  setSetting('adsgram_enabled', enabled ? '1' : '0');
  res.json({ settings: getPublicSettings(), adsgramEnabled: enabled });
});

app.get('/api/cron/deposits', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    await checkDeposits();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: safeErr(e, 'Deposit check failed') });
  }
});

app.get('/api/setup', requireAdmin, async (req, res) => {
  try {
    await ensureBotConfigured();
    res.json({ ok: true, webAppUrl: normalizeWebAppUrl(process.env.WEBAPP_URL) });
  } catch (e) {
    res.status(500).json({ error: safeErr(e, 'Setup failed') });
  }
});

/** Register Telegram webhook — call once after deploy (Bearer CRON_SECRET). */
app.post('/api/bot/setup', async (req, res) => {
  const secret = process.env.CRON_SECRET || process.env.SETUP_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (!process.env.BOT_TOKEN) {
    return res.status(400).json({ error: 'BOT_TOKEN not set in environment' });
  }
  if (!normalizeWebAppUrl(process.env.WEBAPP_URL)) {
    return res.status(400).json({ error: 'WEBAPP_URL not set in environment' });
  }
  try {
    await ensureBotConfigured();
    const webhook = await getWebhookInfo();
    res.json({
      ok: true,
      webAppUrl: normalizeWebAppUrl(process.env.WEBAPP_URL),
      webhook: {
        url: webhook?.url || '',
        pending: webhook?.pending_update_count ?? 0
      }
    });
  } catch (e) {
    res.status(500).json({ error: safeErr(e, 'Bot setup failed') });
  }
});

app.get('/tonconnect-manifest.json', (req, res) => {
  const base = getManifestBase();
  if (!base) return res.status(503).json({ error: 'App URL not configured' });
  res.json({
    url: base,
    name: 'Minex',
    iconUrl: `${base}/tonconnect-icon.png`,
    termsOfUseUrl: base,
    privacyPolicyUrl: base
  });
});

app.use(express.static(frontendDist));
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(join(frontendDist, 'index.html'), err => {
    if (err) res.status(404).send('Frontend not built');
  });
});

async function start() {
  await initializeApp();
  app.listen(PORT, () => {
    console.log(`Minex server on port ${PORT}`);
    if (!process.env.WEBAPP_URL) {
      console.warn('WEBAPP_URL not set — configure for Telegram');
    }
  });
}

export default app;

if (!process.env.VERCEL) {
  start().catch(console.error);
}
