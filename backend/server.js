import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { join, dirname } from 'path';
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import {
  getOrCreateUser,
  getUser,
  MIN_USER_PROMO_MN,
  MIN_USER_PROMO_USES,
  getReferrals,
  getReferralStats,
  claimDailyMine,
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
  setSetting
} from './db.js';
import {
  initTon,
  getWalletBalance,
  sendTon,
  wallet
} from './ton.js';
import {
  initBot,
  processUpdate,
  notifyDeposit,
  notifyWithdraw,
  broadcast,
  checkChannelMembership,
  normalizeWebAppUrl
} from './bot.js';
import { startDepositMonitor, setDepositNotifier } from './depositMonitor.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;
const ADMIN_ID = String(process.env.ADMIN_TELEGRAM_ID);

app.use(cors());
app.use(express.json());

function verifyTelegramUser(req) {
  const initData = req.headers['x-telegram-init-data'] || req.body?.initData;
  const telegramId = req.headers['x-telegram-id'] || req.body?.telegramId;
  if (telegramId) return String(telegramId);
  if (initData) {
    try {
      const params = new URLSearchParams(initData);
      const user = JSON.parse(params.get('user') || '{}');
      if (user.id) return String(user.id);
    } catch {}
  }
  return null;
}

function isAdmin(id) {
  return String(id) === ADMIN_ID;
}

function checkBanned(req, res) {
  const id = verifyTelegramUser(req);
  if (!id) return null;
  if (isUserBanned(id)) {
    res.status(403).json({ error: 'Account banned', code: 'banned' });
    return null;
  }
  return id;
}

app.post('/api/webhook', async (req, res) => {
  try {
    await processUpdate(req.body);
  } catch (e) {
    console.error('Webhook error:', e.message);
  }
  res.json({ ok: true });
});

app.get('/api/health', (_, res) => res.json({ ok: true }));

app.post('/api/auth', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  if (isUserBanned(id)) return res.status(403).json({ error: 'Account banned', code: 'banned' });

  const { username, firstName, referrerId } = req.body;
  const user = getOrCreateUser(id, {
    username,
    first_name: firstName,
    referrer_id: referrerId
  });

  res.json({
    user: sanitizeUser(user),
    isAdmin: isAdmin(id),
    settings: getPublicSettings()
  });
});

app.post('/api/settings/language', (req, res) => {
  const id = checkBanned(req, res);
  if (!id) return;
  const { language } = req.body;
  const result = setLanguage(id, language);
  if (result.error) return res.status(400).json(result);
  const user = getUser(id);
  res.json({ user: sanitizeUser(user) });
});

function getPublicSettings() {
  return {
    depositAddress: process.env.DEPOSIT_ADDRESS,
    depositRateMn: Number(process.env.DEPOSIT_RATE_MN || 1000),
    minWithdrawGram: Number(process.env.MIN_WITHDRAW_GRAM || 0.001),
    dailyMineRate: Number(process.env.DAILY_MINE_GRAM_PER_1000_MN || process.env.DAILY_MINE_GRAM_PER_100_MN || 0.04),
    dailyMinePerMn: 1000,
    referralBonus: Number(process.env.REFERRAL_BONUS_MN || 50),
    referralPercent: Number(process.env.REFERRAL_PERCENT || 5),
    minPromoMn: MIN_USER_PROMO_MN,
    minPromoUses: MIN_USER_PROMO_USES,
    botUsername: 'Minexnbot',
    adsgramEnabled: getSetting('adsgram_enabled', '0') === '1',
    adsgramBlockId: '44132'
  };
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    telegramId: u.telegram_id,
    username: u.username,
    firstName: u.first_name,
    mnBalance: u.mn_balance,
    gramBalance: u.gram_balance,
    walletAddress: u.wallet_address,
    depositMemo: u.deposit_memo,
    lastMineAt: u.last_mine_at,
    referrerId: u.referrer_id,
    language: u.language || 'en',
    banned: u.banned === 1,
    dailyReward: dailyMineReward(u.mn_balance)
  };
}

app.get('/api/user', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  const user = getUser(id);
  if (!user) return res.status(404).json({ error: 'Not found' });
  res.json({ user: sanitizeUser(user), isAdmin: isAdmin(id), settings: getPublicSettings() });
});

app.post('/api/mine', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  const result = claimDailyMine(id);
  if (result.error) return res.status(400).json(result);
  const user = getUser(id);
  res.json({ ...result, user: sanitizeUser(user) });
});

app.post('/api/wallet/connect', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  const { address } = req.body;
  if (!address) return res.status(400).json({ error: 'Address required' });
  setWallet(id, address);
  const user = getUser(id);
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/wallet/disconnect', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  setWallet(id, null);
  const user = getUser(id);
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/withdraw', async (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  const { amount } = req.body;
  const result = requestWithdraw(id, Number(amount));
  if (result.error) return res.status(400).json(result);

  try {
    await sendTon(result.wallet, result.amount, '@Minexnbot');
    completeWithdraw(result.id, 'auto', 'completed');
    await notifyWithdraw(id, result.amount, true);
    const user = getUser(id);
    res.json({ success: true, user: sanitizeUser(user) });
  } catch (e) {
    failWithdraw(result.id);
    await notifyWithdraw(id, result.amount, false, e.message);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/referrals', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  const refs = getReferrals(id);
  const stats = getReferralStats(id);
  res.json({
    referrals: refs.map(r => ({
      telegramId: r.telegram_id,
      username: r.username,
      firstName: r.first_name,
      mnBalance: r.mn_balance
    })),
    stats,
    link: `https://t.me/Minexnbot?start=ref${id}`
  });
});

app.post('/api/promo/use', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  const { code } = req.body;
  const result = usePromo(id, code);
  if (result.error) return res.status(400).json(result);
  const user = getUser(id);
  res.json({ ...result, user: sanitizeUser(user) });
});

app.post('/api/promo/create', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  const { code, rewardMn, maxUses } = req.body;
  if (!code || !rewardMn || !maxUses) return res.status(400).json({ error: 'Missing fields' });
  const result = createUserPromo(id, code, Number(rewardMn), Number(maxUses));
  if (result.error) return res.status(400).json(result);
  const user = getUser(id);
  const promos = getUserPromos(id);
  res.json({ ...result, user: sanitizeUser(user), promos });
});

app.get('/api/promo/my', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  res.json({ promos: getUserPromos(id) });
});

app.get('/api/tasks', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  res.json({ tasks: getTasksForUser(id) });
});

app.post('/api/tasks/complete', async (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  const task = getTask(req.body.taskId);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const verifyTypes = ['channel', 'group'];
  if (task.verify && verifyTypes.includes(task.type)) {
    const chat = task.chat_id || task.url;
    if (!chat) return res.status(400).json({ error: 'Task misconfigured' });
    const ok = await checkChannelMembership(id, chat);
    if (!ok) {
      return res.status(400).json({
        error: 'Not verified — join then press Verify again',
        code: 'not_joined'
      });
    }
  }

  const result = completeTask(id, req.body.taskId);
  if (result.error) return res.status(400).json(result);
  const user = getUser(id);
  res.json({ ...result, user: sanitizeUser(user) });
});

app.get('/api/channels', async (req, res) => {
  const id = verifyTelegramUser(req);
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  const channels = getChannels();
  const checks = await Promise.all(
    channels.map(async ch => ({
      ...ch,
      subscribed: await checkChannelMembership(id, ch.username)
    }))
  );
  const allSubscribed = checks.length === 0 || checks.every(c => c.subscribed);
  res.json({ channels: checks, allSubscribed });
});

// Admin routes
app.get('/api/admin/stats', async (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const stats = getStats();
  const hotBalance = await getWalletBalance();
  res.json({ stats, hotBalance, settings: getPublicSettings() });
});

app.post('/api/admin/broadcast', async (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const { text } = req.body;
  const { db } = await import('./db.js');
  const users = db.prepare('SELECT telegram_id FROM users').all();
  await broadcast(text, users.map(u => u.telegram_id));
  res.json({ sent: users.length });
});

app.get('/api/admin/channels', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  res.json({ channels: getChannels() });
});

app.post('/api/admin/channels', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const { title, username, url } = req.body;
  addChannel(title, username, url);
  res.json({ channels: getChannels() });
});

app.delete('/api/admin/channels/:id', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  deleteChannel(req.params.id);
  res.json({ channels: getChannels() });
});

app.get('/api/admin/promos', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  res.json({ promos: getAllPromos() });
});

app.post('/api/admin/promos', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const { code, rewardMn, rewardGram, maxUses } = req.body;
  const result = createAdminPromo(code, Number(rewardMn || 0), Number(rewardGram || 0), Number(maxUses));
  if (result.error) return res.status(400).json(result);
  res.json({ promos: getAllPromos() });
});

app.delete('/api/admin/promos/:id', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  deletePromo(req.params.id);
  res.json({ promos: getAllPromos() });
});

app.get('/api/admin/tasks', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  res.json({ tasks: getAllTasks() });
});

app.post('/api/admin/tasks', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const { title, description, rewardMn, rewardGram, type, url, chatId, verify } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required' });
  addTask(
    title,
    description,
    Number(rewardMn || 0),
    Number(rewardGram || 0),
    type || 'link',
    url || '',
    chatId || '',
    verify
  );
  res.json({ tasks: getAllTasks() });
});

app.delete('/api/admin/tasks/:id', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  deleteTask(req.params.id);
  res.json({ tasks: getAllTasks() });
});

app.get('/api/admin/deposits', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  res.json({ deposits: getDeposits() });
});

app.get('/api/admin/withdrawals', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  res.json({ withdrawals: getAllWithdrawals() });
});

app.get('/api/admin/users', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const q = req.query.q || '';
  const users = q ? searchUsers(q, 100) : getAllUsers(100);
  res.json({ users: users.map(sanitizeAdminUser) });
});

app.post('/api/admin/users/ban', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const { telegramId } = req.body;
  if (!telegramId) return res.status(400).json({ error: 'telegramId required' });
  banUser(telegramId);
  res.json({ success: true, user: sanitizeAdminUser(getUser(telegramId)) });
});

app.post('/api/admin/users/unban', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const { telegramId } = req.body;
  if (!telegramId) return res.status(400).json({ error: 'telegramId required' });
  unbanUser(telegramId);
  res.json({ success: true, user: sanitizeAdminUser(getUser(telegramId)) });
});

app.post('/api/admin/users/balance', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const { telegramId, mnDelta, gramDelta } = req.body;
  const result = adjustBalance(telegramId, mnDelta, gramDelta);
  if (result.error) return res.status(400).json(result);
  res.json({ success: true, user: sanitizeAdminUser(getUser(telegramId)) });
});

app.post('/api/admin/settings', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const { depositRateMn, minWithdrawGram, dailyMineRate, referralBonus, referralPercent } = req.body;
  if (depositRateMn) process.env.DEPOSIT_RATE_MN = String(depositRateMn);
  if (minWithdrawGram) process.env.MIN_WITHDRAW_GRAM = String(minWithdrawGram);
  if (dailyMineRate) process.env.DAILY_MINE_GRAM_PER_1000_MN = String(dailyMineRate);
  if (referralBonus) process.env.REFERRAL_BONUS_MN = String(referralBonus);
  if (referralPercent) process.env.REFERRAL_PERCENT = String(referralPercent);
  res.json({ settings: getPublicSettings() });
});

app.post('/api/admin/adsgram', (req, res) => {
  const id = verifyTelegramUser(req);
  if (!isAdmin(id)) return res.status(403).json({ error: 'Forbidden' });
  const enabled = Boolean(req.body?.enabled);
  setSetting('adsgram_enabled', enabled ? '1' : '0');
  res.json({ settings: getPublicSettings(), adsgramEnabled: enabled });
});

const frontendDist = join(__dirname, '../frontend/dist');

function webAppBaseFromRequest(req) {
  const fromEnv = normalizeWebAppUrl(process.env.WEBAPP_URL);
  if (fromEnv) return fromEnv;
  return `${req.protocol}://${req.get('host')}`;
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
  writeFileSync(join(frontendDist, 'tonconnect-manifest.json'), JSON.stringify(manifest, null, 2));
}

app.get('/tonconnect-manifest.json', (req, res) => {
  const base = webAppBaseFromRequest(req);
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
  await initTon();
  setDepositNotifier(notifyDeposit);
  startDepositMonitor();

  const server = app.listen(PORT, async () => {
    console.log(`Minex server on port ${PORT}`);

    let webAppUrl = normalizeWebAppUrl(process.env.WEBAPP_URL);
    if (!webAppUrl) {
      webAppUrl = `http://localhost:${PORT}`;
      console.warn('WEBAPP_URL not set — configure tunnel for Telegram');
    }
    writeTonConnectManifest(webAppUrl);
    try {
      await initBot(webAppUrl);
    } catch (e) {
      console.error('Bot init error:', e.message);
    }
  });
}

start().catch(console.error);
