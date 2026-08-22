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

/** Premium custom emoji (fallback unicode if custom emoji unavailable) */
const PE = {
  gem: '<tg-emoji emoji-id="5447414876018317422">💎</tg-emoji>',
  star: '<tg-emoji emoji-id="5368324170671202286">⭐</tg-emoji>',
  fire: '<tg-emoji emoji-id="5440664436851826068">🔥</tg-emoji>',
  rocket: '<tg-emoji emoji-id="5406530626196498192">🚀</tg-emoji>',
  gift: '<tg-emoji emoji-id="5415931237114248467">🎁</tg-emoji>',
  bolt: '<tg-emoji emoji-id="5431166371825838386">⚡</tg-emoji>',
  money: '<tg-emoji emoji-id="5410726568405245913">💰</tg-emoji>',
  check: '<tg-emoji emoji-id="5362314581883471212">✅</tg-emoji>'
};

const WELCOME = {
  en: `${PE.gem} <b>Welcome to MINEX</b> ${PE.star}

${PE.fire} <b>Earn MN · Withdraw Gram</b>

━━━━━━━━━━━━━━━━━━━━
${PE.gem} <b>Daily Mining</b>
   Earn Gram from your MN balance

${PE.bolt} <b>Auto Deposit</b>
   Unique memo · instant credit

${PE.money} <b>Withdraw</b>
   Gram sent to your wallet

👥 <b>Referrals</b>
   50 MN + 5% of daily mining

${PE.gift} <b>Promo Codes</b>
   Share rewards with friends
━━━━━━━━━━━━━━━━━━━━

${PE.rocket} Tap <b>Open Minex</b> below to start!`,

  ar: `${PE.gem} <b>مرحباً في MINEX</b> ${PE.star}

${PE.fire} <b>اكسب MN · اسحب Gram</b>

━━━━━━━━━━━━━━━━━━━━
⛏️ <b>التعدين اليومي</b>
   اكسب Gram من رصيد MN

${PE.bolt} <b>إيداع تلقائي</b>
   ميمو خاص · إضافة فورية

${PE.money} <b>السحب</b>
   Gram لمحفظتك مباشرة

👥 <b>الإحالات</b>
   50 MN + 5% من تعدينهم

${PE.gift} <b>برومو كود</b>
   شارك المكافآت مع أصدقائك
━━━━━━━━━━━━━━━━━━━━

${PE.rocket} اضغط <b>Open Minex</b> للبدء!`,

  fa: `${PE.gem} <b>خوش آمدید به MINEX</b> ${PE.star}

${PE.fire} <b>MN بساز · Gram برداشت</b>

━━━━━━━━━━━━━━━━━━━━
⛏️ <b>استخراج روزانه</b>
   Gram از موجودی MN

${PE.bolt} <b>واریز خودکار</b>
   memo شخصی · اعتبار فوری

${PE.money} <b>برداشت</b>
   Gram به کیف پول شما

👥 <b>معرفی</b>
   50 MN + 5% استخراج روزانه

${PE.gift} <b>کد پرومو</b>
   پاداش را به اشتراک بگذار
━━━━━━━━━━━━━━━━━━━━

${PE.rocket} <b>Open Minex</b> را بزن!`,

  ru: `${PE.gem} <b>Добро пожаловать в MINEX</b> ${PE.star}

${PE.fire} <b>Заработай MN · Вывод Gram</b>

━━━━━━━━━━━━━━━━━━━━
⛏️ <b>Дневный майнинг</b>
   Gram из баланса MN

${PE.bolt} <b>Авто-депозит</b>
   Уникальный memo · мгновенно

${PE.money} <b>Вывод</b>
   Gram на ваш кошелёк

👥 <b>Рефералы</b>
   50 MN + 5% дневного майнинга

${PE.gift} <b>Промо-коды</b>
   Делись наградами с друзьями
━━━━━━━━━━━━━━━━━━━━

${PE.rocket} Нажми <b>Open Minex</b> ниже!`
};

function getWelcomeMessage(lang = 'en') {
  return WELCOME[lang] || WELCOME.en;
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
  await sendMessage(chatId, getWelcomeMessage(lang), {
    reply_markup: {
      inline_keyboard: [
        [{ text: '⛏️ Open Minex', web_app: { url: webAppUrl } }]
      ]
    }
  });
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
    `${PE.check} <b>Deposit Received!</b>\n\n${amountTon} TON → <b>${amountMn} MN</b> credited instantly.`
  );
}

export async function notifyWithdraw(userId, amount, success, error) {
  if (success) {
    await sendMessage(userId, `${PE.check} <b>Withdrawal Sent!</b>\n\n<b>${amount} Gram</b> sent to your wallet.`);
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
