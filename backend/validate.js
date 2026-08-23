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
