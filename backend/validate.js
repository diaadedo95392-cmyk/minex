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
  try {
    Address.parse(address.trim());
    return true;
  } catch {
    return false;
  }
}

export function sanitizeBroadcastText(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 4000) return null;
  return trimmed;
}
