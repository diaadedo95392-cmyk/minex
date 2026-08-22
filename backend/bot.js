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

export async function setWebhook(url) {
  return tg('setWebhook', { url, allowed_updates: ['message', 'callback_query'] });
}

export async function deleteWebhook() {
  return tg('deleteWebhook');
}

export async function setChatMenuButton(webAppUrl) {
  return tg('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Open Minex',
      web_app: { url: webAppUrl }
    }
  });
}

export async function setMyCommands() {
  return tg('setMyCommands', {
    commands: [{ command: 'start', description: 'Start Minex' }]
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

export async function answerCallback(callbackId, text = '') {
  return tg('answerCallbackQuery', { callback_query_id: callbackId, text });
}

/** Verified custom emoji id (works with this bot) */
const ICON_EMOJI_ID = '5368324170671202286';

const E = {
  cool: '😎',
  coin: '🪙',
  friends: '👥',
  down: '👇',
  news: '📢',
  check: '✅'
};

const WELCOME_LINES = {
  en: (name) => [
    `${E.cool} Welcome to <b>Minex</b>, <b>${name}</b>!`,
    `${E.coin} Start mining <b>Gram</b> by tapping the coin!`,
    `${E.friends} Invite friends and earn <b>MN</b> rewards!`,
    `${E.down} Press the button below to start:`
  ],
  ar: (name) => [
    `${E.cool} مرحباً في <b>Minex</b>، <b>${name}</b>!`,
    `${E.coin} ابدأ تعدين <b>Gram</b> بالضغط على العملة!`,
    `${E.friends} ادعُ أصدقاءك واكسب مكافآت <b>MN</b>!`,
    `${E.down} اضغط الزر بالأسفل للبدء:`
  ],
  fa: (name) => [
    `${E.cool} خوش آمدید به <b>Minex</b>، <b>${name}</b>!`,
    `${E.coin} با ضربه روی سکه <b>Gram</b> استخراج کن!`,
    `${E.friends} دوستان را دعوت کن و <b>MN</b> بگیر!`,
    `${E.down} دکمه پایین را بزن:`
  ],
  ru: (name) => [
    `${E.cool} Добро пожаловать в <b>Minex</b>, <b>${name}</b>!`,
    `${E.coin} Нажми на монету и майни <b>Gram</b>!`,
    `${E.friends} Зови друзей и получай <b>MN</b>!`,
    `${E.down} Нажми кнопку ниже:`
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
  const newsUrl = process.env.NEWS_CHANNEL_URL || 'https://t.me/Minexnbot';
  const rows = [
    [{
      text: 'Open Minex',
      web_app: { url: webAppUrl },
      style: 'success',
      icon_custom_emoji_id: ICON_EMOJI_ID
    }]
  ];

  if (newsUrl) {
    rows.push([{
      text: 'Minex News',
      url: newsUrl,
      style: 'primary',
      icon_custom_emoji_id: ICON_EMOJI_ID
    }]);
  }

  return { reply_markup: { inline_keyboard: rows } };
}

export async function handleStart(chatId, userId, username, firstName, startParam) {
  let referrerId = null;
  if (startParam?.startsWith('ref')) {
    referrerId = startParam.replace('ref', '');
  }

  const { getOrCreateUser } = await import('./db.js');
  const user = getOrCreateUser(userId, { username, first_name: firstName, referrer_id: referrerId });
  const lang = user?.language || 'en';

  const webAppUrl = process.env.WEBAPP_URL;
  const markup = buildStartMarkup(webAppUrl);

  try {
    await sendMessage(chatId, getWelcomeMessage(lang, firstName), markup);
  } catch (e) {
    console.error('Welcome message failed, sending fallback:', e.message);
    try {
      await sendMessage(
        chatId,
        `${E.cool} <b>Welcome to Minex!</b>\n\n${E.down} Tap the button below:`,
        markup
      );
    } catch (e2) {
      console.error('Fallback welcome failed:', e2.message);
      await tg('sendMessage', {
        chat_id: chatId,
        text: 'Welcome to Minex! Open the app from the menu button.',
        reply_markup: markup.reply_markup
      });
    }
  }
}

export async function processUpdate(update) {
  if (update.message?.text?.startsWith('/start')) {
    const msg = update.message;
    const startParam = msg.text.split(' ')[1] || '';
    await handleStart(
      msg.chat.id,
      msg.from.id,
      msg.from.username,
      msg.from.first_name,
      startParam
    );
  }
}

export async function initBot(webAppUrl) {
  process.env.WEBAPP_URL = webAppUrl;
  await deleteWebhook();
  await setMyCommands();
  await setChatMenuButton(webAppUrl);
  const webhookUrl = `${webAppUrl.replace(/\/$/, '')}/api/webhook`;
  await setWebhook(webhookUrl);
  console.log('Bot webhook set:', webhookUrl);
}

export async function notifyDeposit(userId, amountTon, amountMn) {
  await sendMessage(userId,
    `${E.check} <b>Deposit Received!</b>\n\n${amountTon} TON → <b>${amountMn} MN</b> credited instantly.`
  );
}

export async function notifyWithdraw(userId, amount, success, error) {
  if (success) {
    await sendMessage(userId, `${E.check} <b>Withdrawal Sent!</b>\n\n<b>${amount} Gram</b> sent to your wallet.`);
  } else {
    await sendMessage(userId, `❌ Withdrawal failed: ${error}. Balance refunded.`);
  }
}

export async function broadcast(text, userIds) {
  for (const id of userIds) {
    try {
      await sendMessage(id, text);
    } catch {}
  }
}
