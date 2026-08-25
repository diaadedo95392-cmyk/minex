const BOT_TOKEN = process.env.BOT_TOKEN;
const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

async function tg(method, body = {}) {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || 'Telegram API error');
  return data.result;
}

export async function sendMessage(chatId, text, extra = {}) {
  return tg('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra });
}

export async function setWebhook(url, secretToken) {
  const body = { url, allowed_updates: ['message', 'callback_query'] };
  if (secretToken) body.secret_token = secretToken;
  return tg('setWebhook', body);
}

export async function deleteWebhook() {
  return tg('deleteWebhook');
}

export async function getWebhookInfo() {
  return tg('getWebhookInfo');
}

export async function setChatMenuButton(webAppUrl, chatId = null) {
  const url = normalizeWebAppUrl(webAppUrl);
  const body = {
    menu_button: {
      type: 'web_app',
      text: 'Open Minex',
      web_app: { url }
    }
  };
  if (chatId) body.chat_id = chatId;
  return tg('setChatMenuButton', body);
}

export function normalizeWebAppUrl(url) {
  if (!url) return url;
  return String(url).trim().replace(/\/+$/, '');
}

/** Sync default + per-user menu "Open" buttons with current mini app URL */
export async function syncOpenAppButton(webAppUrl, chatId = null) {
  const url = normalizeWebAppUrl(webAppUrl);
  if (!url || !url.startsWith('https://')) {
    throw new Error('WEBAPP_URL must be a valid HTTPS URL');
  }
  await setChatMenuButton(url, chatId);
  if (!chatId) {
    console.log('Open Minex menu button set:', url);
  }
}

export async function setMyCommands() {
  return tg('setMyCommands', {
    commands: [
      { command: 'start', description: 'Start Minex' },
      { command: 'ref', description: 'Get your referral link' }
    ]
  });
}

export async function checkChannelMembership(userId, channelUsername) {
  try {
    let chatId = channelUsername;
    if (chatId && !String(chatId).startsWith('@') && !/^-?\d+$/.test(String(chatId))) {
      chatId = `@${chatId}`;
    }
    const member = await tg('getChatMember', {
      chat_id: chatId,
      user_id: Number(userId)
    });
    return ['member', 'administrator', 'creator'].includes(member.status);
  } catch (e) {
    console.error('Membership check failed:', e.message);
    return false;
  }
}

export async function checkBotStarted(userId) {
  return true;
}

export function buildReferralLink(userId) {
  const bot = process.env.BOT_USERNAME || 'Minexnbot';
  const name = String(bot).replace(/^@/, '');
  return `https://t.me/${name}?start=ref${userId}`;
}

const REF_MESSAGES = {
  en: (link) =>
    `${pe('friends')} <b>Your referral link:</b>\n\n<code>${link}</code>\n\nCopy this link and paste it in the Minex app task field.`,
  ar: (link) =>
    `${pe('friends')} <b>رابط إحالتك:</b>\n\n<code>${link}</code>\n\nانسخ الرابط والصقه في خانة المهمة داخل تطبيق Minex.`,
  fa: (link) =>
    `${pe('friends')} <b>لینک معرفی شما:</b>\n\n<code>${link}</code>\n\nلینک را کپی و در کادر مأموریت در اپ بچسبانید.`,
  ru: (link) =>
    `${pe('friends')} <b>Ваша реферальная ссылка:</b>\n\n<code>${link}</code>\n\nСкопируйте и вставьте в поле задания в приложении Minex.`
};

export async function sendReferralLink(chatId, userId, lang = 'en') {
  const link = buildReferralLink(userId);
  const text = REF_MESSAGES[lang]?.(link) || REF_MESSAGES.en(link);
  await sendMessage(chatId, text);
}

export async function answerCallback(callbackId, text = '') {
  return tg('answerCallbackQuery', { callback_query_id: callbackId, text });
}

/**
 * Premium animated emojis from HandEmoji sticker set (verified for this bot).
 * @see https://core.telegram.org/bots/api#html-style
 */
const PE = {
  welcome: { id: '5413807449134079799', fb: '🤓' },
  mine: { id: '5377548235709619284', fb: '🤑' },
  friends: { id: '5463090760041634232', fb: '🤝' },
  down: { id: '5420363154070707696', fb: '👆' },
  app: { id: '5368324170671202286', fb: '👍' },
  news: { id: '5255907722435501318', fb: '📈' },
  check: { id: '5381888390356541373', fb: '👏' },
  pending: { id: '5381888390356541373', fb: '⏳' }
};

function pe(key) {
  const e = PE[key];
  return `<tg-emoji emoji-id="${e.id}">${e.fb}</tg-emoji>`;
}

const WELCOME_LINES = {
  en: (name) => [
    `${pe('welcome')} Welcome to <b>Minex</b>, <b>${name}</b>!`,
    `${pe('mine')} 1) <b>Start Mining</b> 2) After <b>24 hours</b> press <b>Collect Reward</b>!`,
    `${pe('friends')} Invite friends and earn <b>MN</b> rewards!`,
    `${pe('down')} Press the button below to start:`
  ],
  ar: (name) => [
    `${pe('welcome')} مرحباً في <b>Minex</b>، <b>${name}</b>!`,
    `${pe('mine')} 1) <b>ابدأ التعدين</b> 2) بعد <b>24 ساعة</b> اضغط <b>اجمع المكافأة</b>!`,
    `${pe('friends')} ادعُ أصدقاءك واكسب مكافآت <b>MN</b>!`,
    `${pe('down')} اضغط الزر بالأسفل للبدء:`
  ],
  fa: (name) => [
    `${pe('welcome')} خوش آمدید به <b>Minex</b>، <b>${name}</b>!`,
    `${pe('mine')} 1) <b>شروع استخراج</b> 2) سپس <b>جمع پاداش</b>!`,
    `${pe('friends')} دوستان را دعوت کن و <b>MN</b> بگیر!`,
    `${pe('down')} دکمه پایین را بزن:`
  ],
  ru: (name) => [
    `${pe('welcome')} Добро пожаловать в <b>Minex</b>, <b>${name}</b>!`,
    `${pe('mine')} 1) <b>Начать майнинг</b> 2) Затем <b>Собрать награду</b>!`,
    `${pe('friends')} Зови друзей и получай <b>MN</b>!`,
    `${pe('down')} Нажми кнопку ниже:`
  ]
};

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getWelcomeMessage(lang = 'en', firstName = 'Friend') {
  const name = escapeHtml(firstName || 'Friend');
  const lines = WELCOME_LINES[lang]?.(name) || WELCOME_LINES.en(name);
  return lines.join('\n\n');
}

function buildStartMarkup(webAppUrl) {
  const url = normalizeWebAppUrl(webAppUrl);
  const newsUrl = process.env.NEWS_CHANNEL_URL || 'https://t.me/Minexaa';
  return {
    reply_markup: {
      inline_keyboard: [
        [{ text: '🚀 Open Minex', web_app: { url } }],
        [{ text: '📢 Minex News', url: newsUrl }]
      ]
    }
  };
}

function buildSimpleMarkup(webAppUrl) {
  const url = normalizeWebAppUrl(webAppUrl);
  return {
    reply_markup: {
      inline_keyboard: [[{ text: 'Open Minex', web_app: { url } }]]
    }
  };
}

export async function handleStart(chatId, userId, username, firstName, startParam) {
  let referrerId = null;
  if (startParam?.startsWith('ref')) {
    referrerId = startParam.replace('ref', '');
  }

  const { getOrCreateUser } = await import('./db.js');
  const user = getOrCreateUser(userId, { username, first_name: firstName, referrer_id: referrerId });
  const lang = user?.language || 'en';

  const webAppUrl = normalizeWebAppUrl(process.env.WEBAPP_URL);
  const markup = buildStartMarkup(webAppUrl);

  try {
    await syncOpenAppButton(webAppUrl, chatId);
  } catch (e) {
    console.error('Menu button sync failed for user:', e.message);
  }

  try {
    await sendMessage(chatId, getWelcomeMessage(lang, firstName), markup);
  } catch (e) {
    console.error('Welcome message failed, sending fallback:', e.message);
    const simple = buildSimpleMarkup(webAppUrl);
    try {
      await sendMessage(
        chatId,
        `Welcome to <b>Minex</b>, <b>${escapeHtml(firstName || 'Friend')}</b>!\n\nTap the button below to open the app.`,
        simple
      );
    } catch (e2) {
      console.error('Fallback welcome failed:', e2.message);
      await tg('sendMessage', {
        chat_id: chatId,
        text: 'Welcome to Minex! Tap Open Minex below.',
        parse_mode: 'HTML',
        reply_markup: simple.reply_markup
      });
    }
  }
}

export async function processUpdate(update) {
  const msg = update.message;
  if (!msg?.text) return;

  if (msg.text.startsWith('/start')) {
    const startParam = msg.text.split(' ')[1] || '';
    await handleStart(
      msg.chat.id,
      msg.from.id,
      msg.from.username,
      msg.from.first_name,
      startParam
    );
    return;
  }

  if (msg.text.startsWith('/ref')) {
    const { getUser } = await import('./db.js');
    const user = getUser(msg.from.id);
    const lang = user?.language || 'en';
    await sendReferralLink(msg.chat.id, msg.from.id, lang);
  }
}

export async function initBot(webAppUrl) {
  const url = normalizeWebAppUrl(webAppUrl);
  process.env.WEBAPP_URL = url;
  await deleteWebhook();
  await setMyCommands();
  await syncOpenAppButton(url);
  const webhookUrl = `${url}/api/webhook`;
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) {
    console.warn('WEBHOOK_SECRET not set — generate one in .env for production');
  }
  await setWebhook(webhookUrl, secret);
  console.log('Bot webhook set:', webhookUrl);
}

export async function notifyDeposit(userId, amountTon, amountMn) {
  await sendMessage(userId,
    `${pe('check')} <b>Deposit Received!</b>\n\n${amountTon} TON → <b>${amountMn} MN</b> credited instantly.`
  );
}

export async function notifyWithdraw(userId, amount, success, error) {
  if (success) {
    await sendMessage(userId, `${pe('check')} <b>Withdrawal Sent!</b>\n\n<b>${amount} Gram</b> sent to your wallet.`);
  } else {
    await sendMessage(userId, `❌ Withdrawal failed: ${error}. Balance refunded.`);
  }
}

function withdrawNotifyChannelId() {
  const raw = String(process.env.WITHDRAW_NOTIFY_CHANNEL || 'minexpaymint').trim();
  if (!raw) return null;
  if (raw.startsWith('@') || /^-?\d+$/.test(raw)) return raw;
  return `@${raw}`;
}

export async function notifyWithdrawChannel({ userId, username, firstName, amount, wallet, requestId }) {
  const chatId = withdrawNotifyChannelId();
  if (!chatId) {
    console.warn('Withdraw channel notify skipped: WITHDRAW_NOTIFY_CHANNEL empty');
    return;
  }
  const name = firstName || 'User';
  const uname = username ? `@${username}` : 'no username';
  const text =
    `💸 <b>تم سحب من مستخدم</b>\n\n` +
    `👤 ${name} (${uname})\n` +
    `🆔 <code>${userId}</code>\n` +
    `💰 <b>المبلغ:</b> ${amount} Gram\n` +
    `📬 <b>عنوان السحب:</b>\n<code>${wallet}</code>\n` +
    `📋 طلب #${requestId}\n\n` +
    `done ${pe('check')}`;
  console.log('Withdraw channel notify →', chatId);
  await sendMessage(chatId, text);
}

export async function notifyWithdrawPending(userId, amount) {
  await sendMessage(
    userId,
    `${pe('pending')} <b>Withdrawal Requested</b>\n\n<b>${amount} Gram</b> — pending manual payment. You will receive it soon.`
  );
}

export async function notifyAdminWithdrawRequest({ userId, username, firstName, amount, wallet, requestId }) {
  const adminId = process.env.ADMIN_TELEGRAM_ID;
  if (!adminId) return;
  const name = firstName || 'User';
  const uname = username ? `@${username}` : 'no username';
  const text =
    `🔔 <b>Withdrawal Request</b>\n\n` +
    `👤 ${name} (${uname})\n` +
    `🆔 <code>${userId}</code>\n` +
    `💰 <b>${amount} Gram</b>\n` +
    `📬 <b>TON wallet (send here):</b>\n<code>${wallet}</code>\n` +
    `📋 Request #${requestId}\n\n` +
    `Send TON manually to the UQ address above, then mark <b>Sent</b> in Admin → Withdraws.`;
  await sendMessage(adminId, text);
}

export async function broadcast(text, userIds) {
  for (const id of userIds) {
    try {
      await sendMessage(id, text);
    } catch {}
  }
}
