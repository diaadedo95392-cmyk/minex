import { randomBytes } from 'crypto';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { loadDbFromBlob, setDbFilePath, hookDbPersist, setUserCountFn, setBlobSyncAllowed, enableBlobSyncAfterFirstWrite, scheduleDbSync } from './dbPersist.js';
import { normalizeTonWalletAddress } from './validate.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.VERCEL
  ? join(tmpdir(), 'minex-data')
  : join(__dirname, 'data');

let _db = null;
let dbReady = false;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    telegram_id TEXT PRIMARY KEY,
    username TEXT,
    first_name TEXT,
    mn_balance REAL DEFAULT 0,
    gram_balance REAL DEFAULT 0,
    wallet_address TEXT,
    deposit_memo TEXT UNIQUE,
    referrer_id TEXT,
    last_mine_at INTEGER DEFAULT 0,
    mine_started_at INTEGER DEFAULT 0,
    language TEXT DEFAULT 'en',
    banned INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS required_channels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    username TEXT,
    url TEXT
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    description TEXT,
    reward_mn REAL DEFAULT 0,
    reward_gram REAL DEFAULT 0,
    type TEXT DEFAULT 'link',
    url TEXT,
    chat_id TEXT,
    verify INTEGER DEFAULT 0,
    active INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS task_completions (
    user_id TEXT,
    task_id INTEGER,
    completed_at INTEGER DEFAULT (strftime('%s','now')),
    PRIMARY KEY (user_id, task_id)
  );

  CREATE TABLE IF NOT EXISTS promo_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    reward_mn REAL DEFAULT 0,
    reward_gram REAL DEFAULT 0,
    max_uses INTEGER DEFAULT 1,
    used_count INTEGER DEFAULT 0,
    creator_id TEXT,
    is_admin INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS promo_uses (
    user_id TEXT,
    promo_id INTEGER,
    used_at INTEGER DEFAULT (strftime('%s','now')),
    PRIMARY KEY (user_id, promo_id)
  );

  CREATE TABLE IF NOT EXISTS withdrawals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    amount_gram REAL,
    wallet TEXT,
    status TEXT DEFAULT 'pending',
    tx_hash TEXT,
    created_at INTEGER DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS deposits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    amount_ton REAL,
    amount_mn REAL,
    memo TEXT,
    tx_hash TEXT UNIQUE,
    created_at INTEGER DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS processed_tx (
    tx_hash TEXT PRIMARY KEY
  );

  CREATE TABLE IF NOT EXISTS referral_earnings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_id TEXT,
    from_user_id TEXT,
    reward_mn REAL DEFAULT 0,
    reward_gram REAL DEFAULT 0,
    type TEXT,
    created_at INTEGER DEFAULT (strftime('%s','now'))
  );
`;

const db = new Proxy({}, {
  get(_, prop) {
    if (!_db) throw new Error('Database not initialized');
    const val = _db[prop];
    if (typeof val === 'function') return val.bind(_db);
    return val;
  }
});

export async function initDatabase() {
  if (dbReady) return;
  const { default: Database } = await import('better-sqlite3');
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });
  const dbPath = join(dataDir, 'minex.db');
  setDbFilePath(dbPath);
  const blob = await loadDbFromBlob(dbPath);
  if (blob.corrupt) {
    console.warn('Using fresh DB — previous cloud snapshot was empty or corrupt');
  }
  _db = new Database(dbPath);
  if (!process.env.VERCEL) {
    _db.pragma('journal_mode = WAL');
  }
  hookDbPersist(_db);
  _db.exec(SCHEMA);
  migrateUserColumns();
  migrateTaskColumns();

  setUserCountFn(() => {
    try {
      return _db.prepare('SELECT COUNT(*) as c FROM users').get().c;
    } catch {
      return 0;
    }
  });

  if (blob.loaded || blob.fromBackup) {
    setBlobSyncAllowed(true);
    if (_db.prepare('SELECT COUNT(*) as c FROM users').get().c > 0) {
      scheduleDbSync();
    }
  } else if (!blob.existed || blob.corrupt) {
    const userCount = _db.prepare('SELECT COUNT(*) as c FROM users').get().c;
    if (userCount > 0) {
      setBlobSyncAllowed(true);
      scheduleDbSync();
    }
  }

  dbReady = true;
}

function genMemo() {
  return 'MX' + randomBytes(5).toString('hex').toUpperCase().slice(0, 10);
}

function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function setSetting(key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value));
}

function migrateUserColumns() {
  const cols = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
  if (!cols.includes('language')) db.exec("ALTER TABLE users ADD COLUMN language TEXT DEFAULT 'en'");
  if (!cols.includes('banned')) db.exec('ALTER TABLE users ADD COLUMN banned INTEGER DEFAULT 0');
  if (!cols.includes('mine_started_at')) db.exec('ALTER TABLE users ADD COLUMN mine_started_at INTEGER DEFAULT 0');
}

function migrateTaskColumns() {
  const cols = db.prepare('PRAGMA table_info(tasks)').all().map(c => c.name);
  if (!cols.includes('verify_referral')) {
    db.exec('ALTER TABLE tasks ADD COLUMN verify_referral INTEGER DEFAULT 0');
  }
  db.exec("UPDATE tasks SET verify = 1 WHERE type IN ('channel', 'group') AND (verify IS NULL OR verify = 0)");
}

function getOrCreateUser(telegramId, data = {}) {
  let user = db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(String(telegramId));
  if (user?.banned) return { ...user, _banned: true };
  if (!user) {
    const memo = genMemo();
    let referrerId = null;
    if (data.referrer_id && data.referrer_id !== String(telegramId)) {
      const refUser = db.prepare('SELECT telegram_id FROM users WHERE telegram_id = ?')
        .get(String(data.referrer_id));
      if (refUser) referrerId = String(data.referrer_id);
    }
    db.prepare(
      `INSERT INTO users (telegram_id, username, first_name, deposit_memo, referrer_id)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      String(telegramId),
      data.username || '',
      data.first_name || '',
      memo,
      referrerId
    );
    enableBlobSyncAfterFirstWrite();
    user = db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(String(telegramId));

    if (referrerId) {
      const bonus = Number(process.env.REFERRAL_BONUS_MN || 5);
      logReferralEarning(referrerId, String(telegramId), bonus, 0, 'signup');
    }
  } else if (data.username || data.first_name) {
    db.prepare('UPDATE users SET username = ?, first_name = ? WHERE telegram_id = ?')
      .run(data.username || user.username, data.first_name || user.first_name, String(telegramId));
    user = db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(String(telegramId));
  }
  return user;
}

function getUser(telegramId) {
  return db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(String(telegramId));
}

function getReferrals(userId) {
  return db.prepare('SELECT * FROM users WHERE referrer_id = ?').all(String(userId));
}

function getReferralStats(userId) {
  const refs = getReferrals(userId);
  const totalEarned = db.prepare(
    `SELECT COALESCE(SUM(reward_mn),0) as mn, COALESCE(SUM(reward_gram),0) as gram
     FROM referral_earnings WHERE referrer_id = ?`
  ).get(String(userId));
  return { count: refs.length, earnedMn: totalEarned?.mn || 0, earnedGram: totalEarned?.gram || 0 };
}

function logReferralEarning(referrerId, fromUserId, mn, gram, type) {
  db.prepare(
    `INSERT INTO referral_earnings (referrer_id, from_user_id, reward_mn, reward_gram, type)
     VALUES (?, ?, ?, ?, ?)`
  ).run(String(referrerId), String(fromUserId), mn, gram, type);
  if (mn > 0) {
    db.prepare('UPDATE users SET mn_balance = mn_balance + ? WHERE telegram_id = ?')
      .run(mn, String(referrerId));
  }
  if (gram > 0) {
    db.prepare('UPDATE users SET gram_balance = gram_balance + ? WHERE telegram_id = ?')
      .run(gram, String(referrerId));
  }
}

function dailyMineReward(mnBalance) {
  const rate = Number(process.env.DAILY_MINE_GRAM_PER_1000_MN || process.env.DAILY_MINE_GRAM_PER_100_MN || 0.04);
  return (mnBalance / 1000) * rate;
}

function getAvailableTaskCount(userId) {
  const row = db.prepare(
    `SELECT COUNT(*) as c FROM tasks t
     WHERE t.active = 1 AND NOT EXISTS (
       SELECT 1 FROM task_completions tc WHERE tc.user_id = ? AND tc.task_id = t.id
     )`
  ).get(String(userId));
  return row?.c || 0;
}

const MINE_COLLECT_SECONDS = 86400; // collect reward 24h after starting mining

function startMining(telegramId) {
  const user = getUser(telegramId);
  if (!user) return { error: 'User not found' };
  if (user.mn_balance <= 0) {
    const availableTasks = getAvailableTaskCount(telegramId);
    return {
      error: 'Complete Tasks to earn MN and unlock daily mining',
      code: 'needs_tasks',
      availableTasks
    };
  }

  const now = Math.floor(Date.now() / 1000);
  const last = user.last_mine_at || 0;
  const started = user.mine_started_at || 0;
  const cooldown = 86400;

  if (last > 0 && now - last < cooldown) {
    return { error: 'Already claimed', nextClaim: last + cooldown, code: 'cooldown' };
  }

  if (started > last) {
    return { mineStartedAt: started, alreadyMining: true, nextCollect: started + MINE_COLLECT_SECONDS };
  }

  db.prepare('UPDATE users SET mine_started_at = ? WHERE telegram_id = ?').run(now, String(telegramId));
  return { mineStartedAt: now, nextCollect: now + MINE_COLLECT_SECONDS };
}

function claimDailyMine(telegramId) {
  return db.transaction(() => {
    const user = getUser(telegramId);
    if (!user) return { error: 'User not found' };
    if (user.mn_balance <= 0) {
      const availableTasks = getAvailableTaskCount(telegramId);
      return {
        error: 'Complete Tasks to earn MN and unlock daily mining',
        code: 'needs_tasks',
        availableTasks
      };
    }

    const now = Math.floor(Date.now() / 1000);
    const last = user.last_mine_at || 0;
    const started = user.mine_started_at || 0;
    const cooldown = 86400;

    if (last > 0 && now - last < cooldown) {
      return { error: 'Already claimed', nextClaim: last + cooldown, code: 'cooldown' };
    }

    if (started <= last) {
      return { error: 'Start mining first', code: 'not_started' };
    }

    if (now - started < MINE_COLLECT_SECONDS) {
      return {
        error: 'Collect after 24 hours of mining',
        code: 'mining',
        nextCollect: started + MINE_COLLECT_SECONDS,
        secondsLeft: MINE_COLLECT_SECONDS - (now - started)
      };
    }

    const reward = dailyMineReward(user.mn_balance);
    const updated = db.prepare(
      'UPDATE users SET gram_balance = gram_balance + ?, last_mine_at = ?, mine_started_at = ? WHERE telegram_id = ? AND mine_started_at > ? AND (last_mine_at IS NULL OR last_mine_at = 0 OR ? - last_mine_at >= ?)'
    ).run(reward, now, last, String(telegramId), last, now, cooldown);
    if (updated.changes === 0) {
      return { error: 'Already claimed', nextClaim: last + cooldown };
    }

    if (user.referrer_id) {
      const refPercent = Number(process.env.REFERRAL_PERCENT || 5) / 100;
      const refReward = reward * refPercent;
      logReferralEarning(user.referrer_id, telegramId, 0, refReward, 'mine');
    }

    return { reward, nextClaim: now + cooldown };
  })();
}

const MIN_USER_PROMO_MN = 50;
const MIN_USER_PROMO_USES = 5;

function createUserPromo(creatorId, code, rewardMn, maxUses) {
  return db.transaction(() => {
    const user = getUser(creatorId);
    if (!user) return { error: 'User not found' };
    const mn = Number(rewardMn);
    const uses = Number(maxUses);
    const normalized = String(code || '').trim().toUpperCase();
    if (!normalized) return { error: 'Enter a promo code name' };
    if (!Number.isFinite(mn) || mn < MIN_USER_PROMO_MN) {
      return { error: `Minimum ${MIN_USER_PROMO_MN} MN per person` };
    }
    if (!Number.isFinite(uses) || uses < MIN_USER_PROMO_USES || !Number.isInteger(uses)) {
      return { error: `Minimum ${MIN_USER_PROMO_USES} people` };
    }
    const totalCost = mn * uses;
    if (user.mn_balance < totalCost) {
      return {
        error: `Need ${totalCost} MN (you have ${user.mn_balance} MN)`,
        need: totalCost,
        have: user.mn_balance
      };
    }

    const existing = db.prepare('SELECT id FROM promo_codes WHERE code = ?').get(normalized);
    if (existing) return { error: 'Code already exists' };

    const deducted = db.prepare(
      'UPDATE users SET mn_balance = mn_balance - ? WHERE telegram_id = ? AND mn_balance >= ?'
    ).run(totalCost, String(creatorId), totalCost);
    if (deducted.changes === 0) {
      return { error: `Need ${totalCost} MN (you have ${user.mn_balance} MN)` };
    }

    db.prepare(
      `INSERT INTO promo_codes (code, reward_mn, max_uses, creator_id, is_admin)
       VALUES (?, ?, ?, ?, 0)`
    ).run(normalized, mn, uses, String(creatorId));

    return { success: true, totalCost };
  })();
}

function createAdminPromo(code, rewardMn, rewardGram, maxUses) {
  const existing = db.prepare('SELECT id FROM promo_codes WHERE code = ?').get(code.toUpperCase());
  if (existing) return { error: 'Code already exists' };
  db.prepare(
    `INSERT INTO promo_codes (code, reward_mn, reward_gram, max_uses, is_admin)
     VALUES (?, ?, ?, ?, 1)`
  ).run(code.toUpperCase(), rewardMn, rewardGram, maxUses);
  return { success: true };
}

function usePromo(telegramId, code) {
  return db.transaction(() => {
    const normalized = String(code || '').trim().toUpperCase();
    const promo = db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(normalized);
    if (!promo) return { error: 'Invalid promo code' };

    const used = db.prepare('SELECT 1 FROM promo_uses WHERE user_id = ? AND promo_id = ?')
      .get(String(telegramId), promo.id);
    if (used) return { error: 'You already used this code' };

    const bumped = db.prepare(
      'UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ? AND used_count < max_uses'
    ).run(promo.id);
    if (bumped.changes === 0) return { error: 'Promo code expired' };

    db.prepare('INSERT INTO promo_uses (user_id, promo_id) VALUES (?, ?)')
      .run(String(telegramId), promo.id);

    if (promo.reward_mn > 0) {
      db.prepare('UPDATE users SET mn_balance = mn_balance + ? WHERE telegram_id = ?')
        .run(promo.reward_mn, String(telegramId));
    }
    if (promo.reward_gram > 0) {
      db.prepare('UPDATE users SET gram_balance = gram_balance + ? WHERE telegram_id = ?')
        .run(promo.reward_gram, String(telegramId));
    }

    return { rewardMn: promo.reward_mn, rewardGram: promo.reward_gram };
  })();
}

function getUserPromos(creatorId) {
  return db.prepare('SELECT * FROM promo_codes WHERE creator_id = ? ORDER BY created_at DESC')
    .all(String(creatorId));
}

function getAllPromos() {
  return db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC LIMIT 100').all();
}

function deletePromo(id) {
  db.prepare('DELETE FROM promo_codes WHERE id = ?').run(id);
}

function creditDeposit(userId, amountTon, amountMn, memo, txHash) {
  return db.transaction(() => {
    const inserted = db.prepare('INSERT OR IGNORE INTO processed_tx (tx_hash) VALUES (?)').run(txHash);
    if (inserted.changes === 0) return false;

    db.prepare('UPDATE users SET mn_balance = mn_balance + ? WHERE telegram_id = ?')
      .run(amountMn, String(userId));
    db.prepare(
      `INSERT INTO deposits (user_id, amount_ton, amount_mn, memo, tx_hash) VALUES (?, ?, ?, ?, ?)`
    ).run(String(userId), amountTon, amountMn, memo, txHash);
    return true;
  })();
}

function findUserByMemo(memo) {
  return db.prepare('SELECT * FROM users WHERE deposit_memo = ?').get(memo);
}

function requestWithdraw(userId, amountGram) {
  return db.transaction(() => {
    const user = getUser(userId);
    if (!user) return { error: 'User not found' };
    if (!user.wallet_address) return { error: 'Connect wallet first' };
    const wallet = normalizeTonWalletAddress(user.wallet_address);
    if (!wallet) return { error: 'Invalid TON wallet — reconnect wallet in the app' };
    if (wallet !== user.wallet_address) {
      db.prepare('UPDATE users SET wallet_address = ? WHERE telegram_id = ?')
        .run(wallet, String(userId));
    }
    const min = Number(process.env.MIN_WITHDRAW_GRAM || 0.001);
    if (!Number.isFinite(amountGram) || amountGram < min) {
      return { error: `Minimum withdraw is ${min} Gram` };
    }
    if (user.gram_balance < amountGram) return { error: 'Insufficient Gram balance' };

    const deducted = db.prepare(
      'UPDATE users SET gram_balance = gram_balance - ? WHERE telegram_id = ? AND gram_balance >= ?'
    ).run(amountGram, String(userId), amountGram);
    if (deducted.changes === 0) return { error: 'Insufficient Gram balance' };

    const result = db.prepare(
      `INSERT INTO withdrawals (user_id, amount_gram, wallet, status) VALUES (?, ?, ?, 'pending')`
    ).run(String(userId), amountGram, wallet);

    return { id: result.lastInsertRowid, wallet, amount: amountGram };
  })();
}

function completeWithdraw(id, txHash, status = 'completed') {
  db.prepare('UPDATE withdrawals SET status = ?, tx_hash = ? WHERE id = ?').run(status, txHash, id);
}

function failWithdraw(id) {
  const w = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(id);
  if (w) {
    db.prepare('UPDATE users SET gram_balance = gram_balance + ? WHERE telegram_id = ?')
      .run(w.amount_gram, w.user_id);
    db.prepare('UPDATE withdrawals SET status = ? WHERE id = ?').run('failed', id);
  }
}

function getPendingWithdrawals() {
  return db.prepare('SELECT * FROM withdrawals WHERE status = ? ORDER BY created_at').all('pending');
}

function getWithdrawal(id) {
  return db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(Number(id));
}

function getStats() {
  const users = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const totalMn = db.prepare('SELECT COALESCE(SUM(mn_balance),0) as s FROM users').get().s;
  const totalGram = db.prepare('SELECT COALESCE(SUM(gram_balance),0) as s FROM users').get().s;
  const deposits = db.prepare('SELECT COALESCE(SUM(amount_ton),0) as s FROM deposits').get().s;
  return { users, totalMn, totalGram, deposits };
}

function getChannels() {
  return db.prepare('SELECT * FROM required_channels').all();
}

function addChannel(title, username, url) {
  db.prepare('INSERT INTO required_channels (title, username, url) VALUES (?, ?, ?)').run(title, username, url);
}

function deleteChannel(id) {
  db.prepare('DELETE FROM required_channels WHERE id = ?').run(id);
}

function getTasks() {
  return db.prepare('SELECT * FROM tasks WHERE active = 1').all();
}

function getTasksForUser(userId) {
  return db.prepare(
    `SELECT t.*,
      CASE WHEN tc.user_id IS NOT NULL THEN 1 ELSE 0 END as completed
     FROM tasks t
     LEFT JOIN task_completions tc ON tc.task_id = t.id AND tc.user_id = ?
     WHERE t.active = 1
     ORDER BY completed ASC, t.id DESC`
  ).all(String(userId));
}

function getAllTasks() {
  return db.prepare('SELECT * FROM tasks ORDER BY id DESC').all();
}

function addTask(title, description, rewardMn, rewardGram, type, url, chatId, verify, verifyReferral) {
  const t = type || 'link';
  let vrf = 0;
  if (['channel', 'group'].includes(t)) {
    vrf = verify === false || verify === 0 || verify === '0' ? 0 : 1;
  } else if (t === 'bot') {
    vrf = verify ? 1 : 0;
  } else {
    vrf = verify ? 1 : 0;
  }
  const vref = verifyReferral ? 1 : 0;
  db.prepare(
    `INSERT INTO tasks (title, description, reward_mn, reward_gram, type, url, chat_id, verify, verify_referral)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(title, description || '', rewardMn, rewardGram || 0, t, url || '', chatId || '', vrf, vref);
}

function deleteTask(id) {
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
}

function getTask(id) {
  return db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
}

function completeTask(userId, taskId) {
  const task = getTask(taskId);
  if (!task) return { error: 'Task not found' };
  const done = db.prepare('SELECT 1 FROM task_completions WHERE user_id = ? AND task_id = ?')
    .get(String(userId), taskId);
  if (done) return { error: 'Already completed' };

  db.prepare('INSERT INTO task_completions (user_id, task_id) VALUES (?, ?)')
    .run(String(userId), taskId);
  if (task.reward_mn > 0) {
    db.prepare('UPDATE users SET mn_balance = mn_balance + ? WHERE telegram_id = ?')
      .run(task.reward_mn, String(userId));
  }
  if (task.reward_gram > 0) {
    db.prepare('UPDATE users SET gram_balance = gram_balance + ? WHERE telegram_id = ?')
      .run(task.reward_gram, String(userId));
  }
  return { rewardMn: task.reward_mn, rewardGram: task.reward_gram };
}

function getDeposits(limit = 50) {
  return db.prepare('SELECT * FROM deposits ORDER BY created_at DESC LIMIT ?').all(limit);
}

function setWallet(userId, address) {
  const normalized = address ? normalizeTonWalletAddress(address) : null;
  db.prepare('UPDATE users SET wallet_address = ? WHERE telegram_id = ?')
    .run(normalized, String(userId));
}

function setLanguage(userId, lang) {
  const allowed = ['en', 'ar', 'fa', 'ru'];
  if (!allowed.includes(lang)) return { error: 'Invalid language' };
  db.prepare('UPDATE users SET language = ? WHERE telegram_id = ?').run(lang, String(userId));
  return { success: true };
}

function isUserBanned(telegramId) {
  const u = getUser(telegramId);
  return u?.banned === 1;
}

function banUser(telegramId) {
  db.prepare('UPDATE users SET banned = 1 WHERE telegram_id = ?').run(String(telegramId));
}

function unbanUser(telegramId) {
  db.prepare('UPDATE users SET banned = 0 WHERE telegram_id = ?').run(String(telegramId));
}

function adjustBalance(telegramId, mnDelta, gramDelta) {
  const user = getUser(telegramId);
  if (!user) return { error: 'User not found' };
  const mn = Number(mnDelta) || 0;
  const gram = Number(gramDelta) || 0;
  const newMn = user.mn_balance + mn;
  const newGram = user.gram_balance + gram;
  if (newMn < 0 || newGram < 0) return { error: 'Balance cannot go negative' };
  db.prepare('UPDATE users SET mn_balance = ?, gram_balance = ? WHERE telegram_id = ?')
    .run(newMn, newGram, String(telegramId));
  return { success: true, mnBalance: newMn, gramBalance: newGram };
}

function searchUsers(query, limit = 50) {
  const q = String(query || '').trim();
  if (!q) {
    return db.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT ?').all(limit);
  }
  return db.prepare(
    `SELECT * FROM users WHERE telegram_id LIKE ? OR username LIKE ? OR first_name LIKE ?
     ORDER BY created_at DESC LIMIT ?`
  ).all(`%${q}%`, `%${q}%`, `%${q}%`, limit);
}

function getAllUsers(limit = 100) {
  return db.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT ?').all(limit);
}

function getAllWithdrawals(limit = 100) {
  return db.prepare('SELECT * FROM withdrawals ORDER BY created_at DESC LIMIT ?').all(limit);
}

function sanitizeAdminUser(u) {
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
    banned: u.banned === 1,
    language: u.language || 'en',
    createdAt: u.created_at
  };
}

export {
  MIN_USER_PROMO_MN,
  MIN_USER_PROMO_USES,
  db,
  getSetting,
  setSetting,
  getOrCreateUser,
  getUser,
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
  creditDeposit,
  findUserByMemo,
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
  logReferralEarning
};
