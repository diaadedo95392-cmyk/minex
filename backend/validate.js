import { Address } from '@ton/core';

const PROMO_RE = /^[A-Z0-9_-]{3,24}$/i;

export function isValidPromoCode(code) {
  return typeof code === 'string' && PROMO_RE.test(code.trim());
}

export function normalizePromoCode(code) {
  return String(code || '').trim().toUpperCase();
}

export function parsePositiveAmount(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export function isValidTonAddress(address) {
  if (!address || typeof address !== 'string') return false;
  const trimmed = address.trim();
  if (/^MX[A-Z0-9]+$/i.test(trimmed)) return false;
  try {
    const addr = Address.parse(trimmed);
    return addr.workChain === 0;
  } catch {
    return false;
  }
}

/** User-friendly mainnet TON address (UQ...) for display and payouts */
export function normalizeTonWalletAddress(address) {
  if (!address || typeof address !== 'string') return null;
  const trimmed = address.trim();
  if (!trimmed || /^MX[A-Z0-9]+$/i.test(trimmed)) return null;
  try {
    const addr = Address.parse(trimmed);
    if (addr.workChain !== 0) return null;
    return addr.toString({ urlSafe: true, bounceable: false });
  } catch {
    return null;
  }
}

export function sanitizeBroadcastText(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 4000) return null;
  return trimmed;
}

const REF_LINK_RE = /(?:start=|[?&]start=)ref(\d+)/i;

export function extractTelegramBotUsername(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  if (s.startsWith('@')) return s.slice(1).toLowerCase();
  const m = s.match(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([a-z0-9_]{3,})/i);
  if (m) return m[1].toLowerCase();
  if (/^[a-z0-9_]{3,}$/i.test(s)) return s.toLowerCase();
  return null;
}

export function extractBotUsernameFromTask(task) {
  if (!task) return null;
  return extractTelegramBotUsername(task.chat_id) || extractTelegramBotUsername(task.url);
}

export function isTaskBotReferralLink(link, taskBotUsername, userId, minexBotUsername = 'Minexnbot') {
  const pasted = String(link || '').trim();
  const taskBot = String(taskBotUsername || '').replace(/^@/, '').toLowerCase();
  if (!pasted || !taskBot) return false;

  const minex = String(minexBotUsername || 'Minexnbot').replace(/^@/, '').toLowerCase();
  const lower = pasted.toLowerCase();

  const taskBotRe = new RegExp(`(?:t\\.me|telegram\\.me)/${taskBot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[/?#]|$)`, 'i');
  if (!taskBotRe.test(lower)) return false;

  if (taskBot !== minex) {
    const minexRe = new RegExp(`(?:t\\.me|telegram\\.me)/${minex.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[/?#]|$)`, 'i');
    if (minexRe.test(lower)) return false;
  }

  const uid = String(userId);
  if (!uid || !lower.includes(uid)) return false;

  if (!lower.includes('start=') && !lower.includes('startapp=') && !/[?#]/.test(pasted)) {
    return false;
  }

  return true;
}

export function buildUserReferralLink(userId, botUsername = 'Minexnbot') {
  const bot = String(botUsername || 'Minexnbot').replace(/^@/, '');
  return `https://t.me/${bot}?start=ref${userId}`;
}

export function extractReferralUserId(link) {
  const s = String(link || '').trim();
  const m = s.match(REF_LINK_RE);
  return m ? m[1] : null;
}

export function isUserReferralLink(link, userId, botUsername = 'Minexnbot') {
  const id = extractReferralUserId(link);
  if (!id || id !== String(userId)) return false;
  const bot = String(botUsername || 'Minexnbot').replace(/^@/, '').toLowerCase();
  const lower = String(link || '').trim().toLowerCase();
  return lower.includes(`t.me/${bot}`) || lower.includes('start=ref');
}
