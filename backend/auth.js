import crypto from 'crypto';

const MAX_AUTH_AGE_SEC = 86400;

export function validateTelegramInitData(initData) {
  if (!initData || !process.env.BOT_TOKEN) return null;

  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;

    params.delete('hash');
    const dataCheckString = [...params.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secret = crypto
      .createHmac('sha256', 'WebAppData')
      .update(process.env.BOT_TOKEN)
      .digest();

    const computed = crypto
      .createHmac('sha256', secret)
      .update(dataCheckString)
      .digest('hex');

    if (computed !== hash) return null;

    const authDate = Number(params.get('auth_date'));
    if (!Number.isFinite(authDate)) return null;
    if (Math.floor(Date.now() / 1000) - authDate > MAX_AUTH_AGE_SEC) return null;

    return params;
  } catch {
    return null;
  }
}

export function getUserIdFromInitData(initData) {
  const params = validateTelegramInitData(initData);
  if (!params) return null;
  try {
    const user = JSON.parse(params.get('user') || '{}');
    return user.id ? String(user.id) : null;
  } catch {
    return null;
  }
}

export function getReferrerFromInitData(initData) {
  const params = validateTelegramInitData(initData);
  if (!params) return null;
  const startParam = params.get('start_param') || '';
  if (startParam.startsWith('ref')) {
    const ref = startParam.slice(3).replace(/\D/g, '');
    return ref || null;
  }
  return null;
}

export function getUserProfileFromInitData(initData) {
  const params = validateTelegramInitData(initData);
  if (!params) return null;
  try {
    const user = JSON.parse(params.get('user') || '{}');
    if (!user.id) return null;
    return {
      id: String(user.id),
      username: user.username || '',
      firstName: user.first_name || 'User'
    };
  } catch {
    return null;
  }
}
