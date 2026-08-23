import { TonConnectUI } from '@tonconnect/ui';
import { t, LANGS, isRtl } from './i18n.js';
import { showRewardAd, isAdBlockInactiveError } from './adsgram.js';

const tg = window.Telegram?.WebApp;

function applyTelegramInsets() {
  if (!tg) return;
  const inset = tg.contentSafeAreaInset || tg.safeAreaInset || {};
  const root = document.documentElement;
  root.style.setProperty('--safe-top', `${inset.top || 0}px`);
  root.style.setProperty('--safe-bottom', `${inset.bottom || 0}px`);
}

if (tg) {
  tg.ready();
  tg.expand();
  if (tg.isFullscreen && typeof tg.exitFullscreen === 'function') {
    try { tg.exitFullscreen(); } catch {}
  }
  tg.setHeaderColor('#0a0a12');
  tg.setBackgroundColor('#0a0a12');
  applyTelegramInsets();
  if (typeof tg.onEvent === 'function') {
    tg.onEvent('contentSafeAreaChanged', applyTelegramInsets);
    tg.onEvent('safeAreaChanged', applyTelegramInsets);
  }
}

let tonConnectUI = null;

async function initTonConnect() {
  if (tonConnectUI) return tonConnectUI;
  tonConnectUI = new TonConnectUI({
    manifestUrl: `${window.location.origin}/tonconnect-manifest.json`,
    actionsConfiguration: {
      twaReturnUrl: 'https://t.me/Minexnbot'
    }
  });
  tonConnectUI.onStatusChange(async (wallet) => {
    try {
      if (wallet?.account?.address) {
        const data = await api('/wallet/connect', {
          method: 'POST',
          body: JSON.stringify({ address: wallet.account.address })
        });
        state.user = data.user;
        toast(tr('walletConnected'));
        if (state.tab === 'wallet') render();
      } else {
        const data = await api('/wallet/disconnect', { method: 'POST', body: '{}' });
        state.user = data.user;
        if (state.tab === 'wallet') render();
      }
    } catch (e) {
      toast(e.message);
    }
  });
  return tonConnectUI;
}

function shortAddr(addr) {
  if (!addr) return '';
  if (addr.length < 16) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}

const state = {
  user: null,
  isAdmin: false,
  settings: {},
  tab: 'mine',
  walletSub: 'connect',
  adminTab: 'stats',
  referrals: [],
  refStats: {},
  refLink: '',
  refLinkCopied: false,
  tasks: [],
  channels: [],
  allSubscribed: true,
  myPromos: [],
  adminData: {},
  lang: 'en',
  userSearch: ''
};

function tr(key, vars) {
  return t(key, state.lang, vars);
}

function getUserInfo() {
  if (!tg?.initData) {
    throw new Error(tr('openInTelegram'));
  }
  const u = tg.initDataUnsafe?.user;
  if (!u?.id) throw new Error(tr('openInTelegram'));
  return {
    telegramId: String(u.id),
    username: u.username || '',
    firstName: u.first_name || 'User',
    initData: tg.initData
  };
}

async function api(path, opts = {}) {
  const info = getUserInfo();
  const headers = {
    'Content-Type': 'application/json',
    'x-telegram-init-data': info.initData
  };
  const res = await fetch(`/api${path}`, { ...opts, headers: { ...headers, ...opts.headers } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || tr('requestFailed'));
  return data;
}

function fmt(n, d = 4) {
  return Number(n || 0).toFixed(d).replace(/\.?0+$/, match => match === '.' ? '' : match.replace(/0+$/, '').replace(/\.$/, ''));
}

async function copyText(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast(tr('copied'));
    return true;
  } catch {
    if (tg?.showAlert) tg.showAlert(text);
    else toast(text);
    return false;
  }
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2500);
}

function timeLeft(ts) {
  const diff = ts - Math.floor(Date.now() / 1000);
  if (diff <= 0) return tr('ready');
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  return `${h}h ${m}m ${s}s`;
}

async function init() {
  try {
    if (!tg?.initData) {
      document.getElementById('app').innerHTML = `<div class="error glass">${tr('openInTelegram')}</div>`;
      return;
    }
    const info = getUserInfo();
    let referrerId = null;
    const startParam = tg?.initDataUnsafe?.start_param;
    if (startParam?.startsWith('ref')) {
      referrerId = startParam.replace('ref', '');
    }
    const data = await api('/auth', {
      method: 'POST',
      body: JSON.stringify({
        username: info.username,
        firstName: info.firstName
      })
    });
    state.user = data.user;
    state.isAdmin = data.isAdmin;
    state.settings = data.settings;
    state.lang = data.user?.language || 'en';
    document.documentElement.lang = state.lang;
    document.documentElement.dir = isRtl(state.lang) ? 'rtl' : 'ltr';
    if (data.user?.banned) {
      document.getElementById('app').innerHTML = `<div class="banned-screen glass">${tr('banned')}</div>`;
      return;
    }
    await loadChannels();
    initTonConnect().catch(() => {});
    render();
  } catch (e) {
    document.getElementById('app').innerHTML = `<div class="error">${e.message}</div>`;
  }
}

async function loadChannels() {
  try {
    const data = await api('/channels');
    state.channels = data.channels;
    state.allSubscribed = data.allSubscribed;
  } catch {}
}

async function loadReferrals() {
  const data = await api('/referrals');
  state.referrals = data.referrals;
  state.refStats = data.stats;
  state.refLink = data.link;
}

async function loadTasks() {
  const data = await api('/tasks');
  state.tasks = data.tasks;
}

async function loadMyPromos() {
  const data = await api('/promo/my');
  state.myPromos = data.promos;
}

async function refreshUser() {
  const data = await api('/user');
  state.user = data.user;
  state.settings = data.settings;
}

function render() {
  const app = document.getElementById('app');
  if (!state.allSubscribed && state.channels.length > 0) {
    app.innerHTML = renderSubscribeGate();
    return;
  }
  app.innerHTML = `
    <div class="bg-grid"></div>
    <div class="glow glow-1"></div>
    <div class="glow glow-2"></div>
    <header class="header">
      <div class="logo">
        <span class="logo-icon">⛏️</span>
        <div>
          <div class="logo-title">MINEX</div>
          <div class="logo-sub">${tr('logoSub')}</div>
        </div>
      </div>
      ${state.isAdmin ? '<button class="admin-btn" onclick="window.showAdmin()">👑</button>' : ''}
    </header>
    <main class="main">${renderTab()}</main>
    <nav class="nav">
      ${navBtn('mine', '⛏️', tr('mine'))}
      ${navBtn('tasks', '📋', tr('tasks'))}
      ${navBtn('wallet', '💳', tr('wallet'))}
      ${navBtn('referrals', '👥', tr('referrals'))}
      ${navBtn('promo', '🎁', tr('promo'))}
      ${navBtn('settings', '⚙️', tr('settings'))}
    </nav>
  `;
  if (state.tab === 'wallet' && state.walletSub === 'connect') {
    mountTonConnectButton();
  }
}

async function mountTonConnectButton() {
  const el = document.getElementById('ton-connect-button');
  if (!el) return;
  try {
    const ui = await initTonConnect();
    el.innerHTML = '';
    const btn = document.createElement('button');
    btn.id = 'tc-official';
    btn.type = 'button';
    btn.className = 'btn-ton-connect';
    btn.textContent = ui.connected || state.user?.walletAddress ? tr('manageWallet') : tr('connectWallet');
    btn.onclick = async () => {
      try {
        if (ui.connected) {
          await ui.openModal();
        } else {
          await ui.openModal();
        }
      } catch (e) {
        toast(e.message || tr('walletConnectFailed'));
      }
    };
    el.appendChild(btn);
  } catch (e) {
    el.innerHTML = `<p class="hint">${tr('tonConnectFail')}</p>
      <input type="text" id="walletAddr" class="input" placeholder="${tr('walletPlaceholder')}" />
      <button class="btn-primary" onclick="window.connectWalletManual()">${tr('saveAddress')}</button>`;
  }
}

function navBtn(id, icon, label) {
  return `<button class="nav-btn ${state.tab === id ? 'active' : ''}" onclick="window.setTab('${id}')">
    <span class="nav-icon">${icon}</span>
    <small>${label}</small>
  </button>`;
}

function renderSubscribeGate() {
  return `
    <div class="gate">
      <div class="gate-icon">📢</div>
      <h2>${tr('subscribeRequired')}</h2>
      <p>${tr('subscribeHint')}</p>
      <div class="gate-list">
        ${state.channels.map(ch => `
          <a href="${ch.url}" target="_blank" class="gate-channel ${ch.subscribed ? 'done' : ''}">
            ${ch.subscribed ? '✅' : '📢'} ${ch.title}
          </a>
        `).join('')}
      </div>
      <button class="btn-primary" onclick="window.checkSubs()">${tr('verify')}</button>
    </div>
  `;
}

function renderTab() {
  switch (state.tab) {
    case 'mine': return renderMine();
    case 'tasks': return renderTasks();
    case 'wallet': return renderWallet();
    case 'referrals': return renderReferrals();
    case 'promo': return renderPromo();
    case 'settings': return renderSettings();
    default: return renderMine();
  }
}

function renderMine() {
  const u = state.user;
  const now = Math.floor(Date.now() / 1000);
  const lastMine = u.lastMineAt || 0;
  const mineStarted = u.mineStartedAt || 0;
  const next = lastMine ? lastMine + 86400 : 0;
  const onCooldown = u.mnBalance > 0 && lastMine > 0 && now < next;
  const noBalance = u.mnBalance <= 0;
  const miningActive = !noBalance && !onCooldown && mineStarted > lastMine;
  const canStart = !noBalance && !onCooldown && !miningActive;
  const collectAt = mineStarted + 86400;
  const canCollect = miningActive && now >= collectAt;
  const perThousand = state.settings.dailyMinePerMn || 1000;
  const rate = state.settings.dailyMineRate;

  let actionBtn = '';
  if (noBalance) {
    actionBtn = `<button class="btn-claim btn-tasks" onclick="window.goToTasks()">
      📋 ${tr('completeTasks')}
    </button>
    <p class="mine-hint">${tr('mineHintEarn')}</p>`;
  } else if (onCooldown) {
    actionBtn = `<button class="btn-claim disabled" disabled>
      ⏳ ${tr('nextClaim')} ${timeLeft(next)}
    </button>
    <p class="mine-hint">${tr('mineHint24h')}</p>`;
  } else if (miningActive) {
    actionBtn = canCollect
      ? `<button class="btn-claim btn-collect" onclick="window.collectMine()">
          💎 ${tr('collectMining')}
        </button>
        <p class="mine-hint">${tr('mineHintCollect')}</p>`
      : `<button class="btn-claim disabled" disabled>
          ⏳ ${tr('nextClaim')} ${timeLeft(collectAt)}
        </button>
        <p class="mine-hint">${tr('mineHintMining')}</p>`;
  } else {
    actionBtn = `<button class="btn-claim" onclick="window.startMine()">
      ⛏️ ${tr('startMining')}
    </button>
    <p class="mine-hint">${tr('mineHintStart')}</p>`;
  }

  const orbitClass = noBalance ? 'paused' : onCooldown ? 'cooldown' : miningActive ? 'active' : 'idle';
  const cardClass = noBalance ? 'mine-empty' : miningActive ? 'mining-active' : 'mine-idle';
  const coinAction = canStart
    ? `onclick="window.startMine()"`
    : canCollect
      ? `onclick="window.collectMine()"`
      : '';

  const particles = miningActive
    ? Array.from({ length: 12 }, (_, i) =>
        `<span class="particle" style="--i:${i}"></span>`
      ).join('')
    : '';

  return `
    <div class="balance-card glass shine">
      <div class="balance-row">
        <div class="balance-item">
          <span class="label">${tr('mnBalance')}</span>
          <span class="value cyan">${fmt(u.mnBalance, 2)}</span>
        </div>
        <div class="divider"></div>
        <div class="balance-item">
          <span class="label">${tr('gramBalance')}</span>
          <span class="value purple">${fmt(u.gramBalance, 4)}</span>
        </div>
      </div>
    </div>
    <div class="mine-card glass shine ${cardClass}">
      <div class="mine-orbit ${orbitClass}">
        <div class="orbit-ring r1"></div>
        <div class="orbit-ring r2"></div>
        <div class="orbit-core ${canStart || canCollect ? 'tappable' : ''}" ${coinAction} role="button">
          <div class="core-glow"></div>
          <div class="mine-rate">${noBalance ? '—' : fmt(u.dailyReward, 4)}</div>
          <div class="mine-label">${noBalance ? tr('noMnYet') : tr('gramPer24h')}</div>
        </div>
        ${particles ? `<div class="particles">${particles}</div>` : ''}
      </div>
      <p class="mine-info">${rate} ${tr('mineRateInfo')} <b>${perThousand} MN</b></p>
      ${actionBtn}
    </div>
  `;
}

function taskTypeMeta(type) {
  const map = {
    channel: { icon: '📢', label: tr('taskChannel') },
    group: { icon: '👥', label: tr('taskGroup') },
    bot: { icon: '🤖', label: tr('taskBot') },
    youtube: { icon: '▶️', label: tr('taskYoutube') },
    twitter: { icon: '𝕏', label: tr('taskTwitter') },
    link: { icon: '🔗', label: tr('taskLink') }
  };
  return map[type] || map.link;
}

function taskBotName(t) {
  const fromChat = (t.chat_id || '').trim().replace(/^@/, '');
  if (fromChat && /^[a-z0-9_]+$/i.test(fromChat)) return fromChat;
  const m = (t.url || '').match(/t\.me\/([a-z0-9_]+)/i);
  return m ? m[1] : '';
}

function renderTasks() {
  if (!state.tasks.length) return `<div class="empty glass">${tr('noTasks')}</div>`;
  return state.tasks.map(t => {
    const meta = taskTypeMeta(t.type);
    const done = Number(t.completed) === 1;
    const needsVerify = Number(t.verify) === 1
      || ['channel', 'group'].includes(t.type)
      || (t.type === 'bot' && Number(t.verify_referral) === 1);
    const needsRef = t.type === 'bot' && Number(t.verify_referral) === 1 && !done;
    const refBot = taskBotName(t);
    const safeUrl = (t.url || '').replace(/'/g, "\\'");
    return `
      <div class="task-card glass shine ${done ? 'done' : ''}">
        <div class="task-head">
          <div>
            <span class="task-type">${meta.icon} ${meta.label}</span>
            <h3>${escapeHtml(t.title)}</h3>
          </div>
          <span class="reward">+${t.reward_mn} MN</span>
        </div>
        ${t.description ? `<p>${escapeHtml(t.description)}</p>` : ''}
        ${needsRef ? `
          <div class="task-ref-box">
            <p class="hint">${tr('botTaskRefHint', { bot: refBot ? `@${refBot}` : tr('taskBot') })}</p>
            <ol class="task-steps">
              <li>${tr('botTaskStep1')}</li>
              <li>${tr('botTaskStep2', { bot: refBot ? `@${refBot}` : tr('taskBot') })}</li>
              <li>${tr('botTaskStep3')}</li>
            </ol>
            <input type="text" id="taskRef-${t.id}" class="input task-ref-input" placeholder="${tr('pasteRefLink')}" />
          </div>
        ` : ''}
        <div class="task-actions">
          ${t.url && !done ? `<a href="${t.url}" target="_blank" class="btn-open" onclick="window.openTaskLink(event, '${safeUrl}')">${tr('open')}</a>` : ''}
          ${done
            ? `<button class="btn-sm done" disabled>✅ ${tr('done')}</button>`
            : `<button class="btn-sm verify" onclick="window.completeTask(${t.id})">${needsVerify ? tr('verify') : tr('claim')}</button>`
          }
        </div>
      </div>
    `;
  }).join('');
}

function renderWallet() {
  const u = state.user;
  const subs = [
    { id: 'connect', label: tr('connect') },
    { id: 'deposit', label: tr('deposit') },
    { id: 'withdraw', label: tr('withdraw') }
  ];
  return `
    <div class="wallet-tabs">
      ${subs.map(s => `<button class="wtab ${state.walletSub === s.id ? 'active' : ''}" onclick="window.setWalletSub('${s.id}')">${s.label}</button>`).join('')}
    </div>
    ${state.walletSub === 'connect' ? renderConnect(u) : ''}
    ${state.walletSub === 'deposit' ? renderDeposit(u) : ''}
    ${state.walletSub === 'withdraw' ? renderWithdraw(u) : ''}
  `;
}

function renderDeposit(u) {
  const addr = state.settings.depositAddress || '';
  return `
    <div class="wallet-card glass shine">
      <h3>📥 ${tr('depositTon')}</h3>
      <p class="hint">${tr('depositHint')}</p>
      <div class="field">
        <label>${tr('address')}</label>
        <div class="copy-field" onclick="copyText('${addr}')">
          <code>${addr}</code><span>📋</span>
        </div>
      </div>
      <div class="field">
        <label>${tr('yourMemo')}</label>
        <div class="copy-field highlight" onclick="copyText('${u.depositMemo}')">
          <code>${u.depositMemo}</code><span>📋</span>
        </div>
      </div>
      <p class="rate">${tr('rate')} ${state.settings.depositRateMn} MN</p>
    </div>
  `;
}

function renderWithdraw(u) {
  const connected = !!u.walletAddress;
  return `
    <div class="wallet-card glass shine">
      <h3>💰 ${tr('withdrawGram')}</h3>
      ${connected
        ? `<div class="connected-box">
            <span class="dot"></span>
            <div>
              <small>${tr('withdrawTo')}</small>
              <code class="full-wallet">${u.walletAddress}</code>
            </div>
          </div>
          <div class="balance-sm">${tr('available')}: <b>${fmt(u.gramBalance, 4)} Gram</b></div>
          <input type="number" id="withdrawAmt" class="input" placeholder="${tr('amountGram')}" step="0.001" min="${state.settings.minWithdrawGram}" />
          <button class="btn-primary" onclick="window.doWithdraw()">${tr('withdrawNow')}</button>
          <p class="rate">${tr('withdrawDirect')} ${state.settings.minWithdrawGram} Gram</p>`
        : `<p class="hint">${tr('connectFirst')}</p>
          <button class="btn-claim" onclick="window.setWalletSub('connect')">🔗 ${tr('connectWallet')}</button>`
      }
    </div>
  `;
}

function renderConnect(u) {
  return `
    <div class="wallet-card glass shine connect-card">
      <h3>🔗 ${tr('connectWallet')}</h3>
      <p class="hint">${tr('connectHint')}</p>
      ${u.walletAddress
        ? `<div class="connected-box">
            <span class="dot"></span>
            <div>
              <small>${tr('connected')}</small>
              <code>${shortAddr(u.walletAddress)}</code>
            </div>
          </div>`
        : `<p class="connect-lead">${tr('connectLead')}</p>`
      }
      <div id="ton-connect-button" class="ton-connect-wrap"></div>
      ${u.walletAddress
        ? `<button class="btn-sm disconnect-btn" onclick="window.disconnectWallet()">${tr('disconnect')}</button>`
        : ''
      }
    </div>
  `;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderReferrals() {
  return `
    <div class="wallet-card glass">
      <h3>👥 ${tr('referralProgram')}</h3>
      <div class="ref-stats">
        <div><span>${state.refStats.count || 0}</span><small>${tr('referrals')}</small></div>
        <div><span>${fmt(state.refStats.earnedMn || 0, 0)}</span><small>${tr('mnEarned')}</small></div>
        <div><span>${fmt(state.refStats.earnedGram || 0, 4)}</span><small>${tr('gramEarned')}</small></div>
      </div>
      <p class="hint">${tr('referralHint', { bonus: state.settings.referralBonus, percent: state.settings.referralPercent })}</p>
      <div class="copy-field" onclick="window.copyRefLink()">
        <code>${state.refLink || tr('loading')}</code><span>📋</span>
      </div>
      <div class="ref-actions">
        <button type="button" class="btn-primary" onclick="window.copyRefLink()">${tr('copyRefLink')}</button>
        <button type="button" class="btn-sm" onclick="window.shareRef()">${tr('shareLink')}</button>
      </div>
    </div>
    ${state.referrals.length ? state.referrals.map(r => {
      const name = escapeHtml(r.firstName || r.username || tr('telegramId'));
      const username = r.username ? `@${escapeHtml(r.username)}` : '';
      return `
      <button type="button" class="ref-item glass ref-link" onclick="window.openRefProfile('${r.telegramId}', '${r.username || ''}')">
        <div class="ref-user-main">
          <span class="ref-name">${name}</span>
          ${username ? `<span class="ref-username">${username}</span>` : ''}
        </div>
        <span class="ref-id">${tr('telegramId')}: <b>${r.telegramId}</b></span>
      </button>`;
    }).join('') : `<div class="empty">${tr('noReferrals')}</div>`}
  `;
}

window.openRefProfile = (telegramId, username) => {
  const url = username
    ? `https://t.me/${username}`
    : `tg://user?id=${telegramId}`;
  if (tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, '_blank');
};

function renderSettings() {
  const u = state.user;
  return `
    <div class="wallet-card glass shine">
      <h3>⚙️ ${tr('settingsTitle')}</h3>
      <p class="hint">${tr('selectLanguage')}</p>
      <div class="lang-grid">
        ${LANGS.map(l => `
          <button class="lang-btn ${state.lang === l.code ? 'active' : ''}" onclick="window.setLanguage('${l.code}')">
            <span>${l.flag}</span>
            <span>${l.label}</span>
          </button>
        `).join('')}
      </div>
    </div>
    <div class="wallet-card glass shine">
      <h3>${tr('account')}</h3>
      <p class="hint">${tr('telegramId')}: <b>${u.telegramId}</b></p>
      <p class="hint">${tr('memo')}: <code>${u.depositMemo}</code></p>
    </div>
  `;
}

window.setLanguage = async (code) => {
  try {
    const data = await api('/settings/language', { method: 'POST', body: JSON.stringify({ language: code }) });
    state.user = data.user;
    state.lang = code;
    document.documentElement.lang = code;
    document.documentElement.dir = isRtl(code) ? 'rtl' : 'ltr';
    toast(tr('settingsSaved'));
    render();
  } catch (e) { toast(e.message); }
};

function renderPromo() {
  const bal = state.user?.mnBalance || 0;
  const minMn = state.settings.minPromoMn || 50;
  const minUses = state.settings.minPromoUses || 5;
  return `
    <div class="wallet-card glass shine">
      <h3>🎁 ${tr('usePromo')}</h3>
      <input type="text" id="promoCode" class="input" placeholder="${tr('enterCode')}" />
      <button class="btn-primary" onclick="window.usePromo()">${tr('claimReward')}</button>
    </div>
    <div class="wallet-card glass shine">
      <h3>🎫 ${tr('createPromo')}</h3>
      <p class="hint">${tr('yourBalance')} <b class="cyan">${fmt(bal, 2)} MN</b></p>
      <p class="hint promo-min-hint">${tr('promoMinHint', { mn: minMn, uses: minUses })}</p>
      <input type="text" id="newPromoCode" class="input" placeholder="${tr('codeName')}" />
      <input type="number" id="newPromoAmt" class="input" placeholder="${tr('mnPerPerson')}" min="${minMn}" step="1" oninput="window.updatePromoCost()" />
      <input type="number" id="newPromoUses" class="input" placeholder="${tr('peopleCount')}" min="${minUses}" step="1" oninput="window.updatePromoCost()" />
      <p class="promo-cost" id="promoCostPreview">${tr('totalCost')} —</p>
      <button class="btn-primary" onclick="window.createPromo()">${tr('createPromoBtn')}</button>
    </div>
    ${state.myPromos.length ? `
      <h4 class="section-title">${tr('yourPromos')}</h4>
      ${state.myPromos.map(p => `
        <div class="promo-item glass">
          <b>${p.code}</b> — ${p.reward_mn} MN × ${p.used_count}/${p.max_uses}
        </div>
      `).join('')}
    ` : ''}
  `;
}

// Actions
window.setTab = async (tab) => {
  state.tab = tab;
  if (tab === 'referrals') await loadReferrals();
  if (tab === 'tasks') await loadTasks();
  if (tab === 'promo') await loadMyPromos();
  render();
};

window.setWalletSub = (sub) => {
  state.walletSub = sub;
  render();
};

async function requireRewardAd() {
  if (!state.settings.adsgramEnabled) return true;
  try {
    await showRewardAd();
    return true;
  } catch (result) {
    if (isAdBlockInactiveError(result)) toast(tr('adBlockInactive'));
    else if (result?.error) toast(tr('adLoadError'));
    else toast(tr('adNotCompleted'));
    return false;
  }
}

window.startMine = async () => {
  if (state.user.mnBalance <= 0) {
    window.goToTasks();
    return;
  }
  try {
    const data = await api('/mine/start', { method: 'POST', body: '{}' });
    state.user = data.user;
    toast(tr('miningStarted'));
    render();
  } catch (e) {
    if (e.message?.toLowerCase().includes('task')) window.goToTasks();
    else toast(e.message);
  }
};

window.collectMine = async () => {
  if (state.user.mnBalance <= 0) {
    window.goToTasks();
    return;
  }
  if (!await requireRewardAd()) return;
  try {
    const data = await api('/mine', { method: 'POST', body: '{}' });
    state.user = data.user;
    toast(tr('gramClaimed', { amount: fmt(data.reward, 4) }));
    render();
  } catch (e) {
    if (e.message?.toLowerCase().includes('start')) toast(tr('startMiningFirst'));
    else if (e.message?.toLowerCase().includes('task')) window.goToTasks();
    else toast(e.message);
  }
};

window.goToTasks = async () => {
  state.tab = 'tasks';
  await loadTasks();
  render();
  toast(tr('completeTasksToast'));
};

window.doWithdraw = async () => {
  if (!state.user?.walletAddress) {
    state.walletSub = 'connect';
    render();
    toast(tr('connectWalletFirst'));
    return;
  }
  const amt = document.getElementById('withdrawAmt').value;
  if (!amt || Number(amt) <= 0) {
    toast(tr('enterAmount'));
    return;
  }
  try {
    const data = await api('/withdraw', { method: 'POST', body: JSON.stringify({ amount: Number(amt) }) });
    state.user = data.user;
    toast(tr('withdrawalPending'));
    render();
  } catch (e) { toast(e.message); }
};

window.connectWalletManual = async () => {
  const addr = document.getElementById('walletAddr')?.value?.trim();
  if (!addr) return toast(tr('enterWalletAddress'));
  try {
    const data = await api('/wallet/connect', { method: 'POST', body: JSON.stringify({ address: addr }) });
    state.user = data.user;
    toast(tr('walletConnected'));
    render();
  } catch (e) { toast(e.message); }
};

window.disconnectWallet = async () => {
  try {
    const ui = await initTonConnect();
    if (ui.connected) await ui.disconnect();
    else {
      const data = await api('/wallet/disconnect', { method: 'POST', body: '{}' });
      state.user = data.user;
      render();
    }
    toast(tr('walletDisconnected'));
  } catch (e) { toast(e.message); }
};

window.connectWallet = window.connectWalletManual;

window.usePromo = async () => {
  const code = document.getElementById('promoCode').value.trim();
  try {
    const data = await api('/promo/use', { method: 'POST', body: JSON.stringify({ code }) });
    state.user = data.user;
    toast(tr('claimedMn', { amount: data.rewardMn }));
    render();
  } catch (e) { toast(e.message); }
};

window.createPromo = async () => {
  const code = document.getElementById('newPromoCode').value.trim();
  const rewardMn = Number(document.getElementById('newPromoAmt').value);
  const maxUses = Number(document.getElementById('newPromoUses').value);
  const minMn = state.settings.minPromoMn || 50;
  const minUses = state.settings.minPromoUses || 5;
  if (!code || !rewardMn || !maxUses) {
    toast(tr('fillPromoFields'));
    return;
  }
  if (rewardMn < minMn) {
    toast(tr('promoMinMnError', { mn: minMn }));
    return;
  }
  if (maxUses < minUses) {
    toast(tr('promoMinUsesError', { uses: minUses }));
    return;
  }
  const total = rewardMn * maxUses;
  if (total > (state.user?.mnBalance || 0)) {
    toast(tr('needMn', { total, have: fmt(state.user.mnBalance, 2) }));
    return;
  }
  try {
    const data = await api('/promo/create', {
      method: 'POST',
      body: JSON.stringify({ code, rewardMn, maxUses })
    });
    state.user = data.user;
    state.myPromos = data.promos;
    toast(tr('promoCreatedLocked', { cost: data.totalCost }));
    render();
  } catch (e) { toast(e.message); }
};

window.updatePromoCost = () => {
  const amt = Number(document.getElementById('newPromoAmt')?.value) || 0;
  const uses = Number(document.getElementById('newPromoUses')?.value) || 0;
  const minMn = state.settings.minPromoMn || 50;
  const minUses = state.settings.minPromoUses || 5;
  const el = document.getElementById('promoCostPreview');
  if (!el) return;
  const total = amt * uses;
  const meetsMin = amt >= minMn && uses >= minUses;
  const ok = total > 0 && meetsMin && total <= (state.user?.mnBalance || 0);
  el.textContent = total > 0 ? `${tr('totalCost')} ${total} MN` : `${tr('totalCost')} —`;
  el.style.color = ok || total === 0 ? '' : '#ff6b8a';
};

window.openTaskLink = (e, url) => {
  e.preventDefault();
  if (tg?.openLink) tg.openLink(url);
  else if (tg?.openTelegramLink && url.includes('t.me')) tg.openTelegramLink(url);
  else window.open(url, '_blank');
};

window.completeTask = async (id) => {
  if (!await requireRewardAd()) return;
  const task = state.tasks.find(t => t.id === id);
  const body = { taskId: id };
  if (task?.type === 'bot' && Number(task.verify_referral) === 1) {
    const pasted = document.getElementById(`taskRef-${id}`)?.value?.trim();
    if (!pasted) {
      toast(tr('pasteRefFirst'));
      return;
    }
    body.refLink = pasted;
  }
  try {
    const data = await api('/tasks/complete', { method: 'POST', body: JSON.stringify(body) });
    state.user = data.user;
    toast(tr('verifiedMn', { amount: data.rewardMn }));
    await loadTasks();
    render();
  } catch (e) { toast(e.message); }
};

window.copyRefLink = async () => {
  if (!state.refLink) await loadReferrals();
  const ok = await copyText(state.refLink);
  if (ok) state.refLinkCopied = true;
};

window.checkSubs = async () => {
  await loadChannels();
  if (state.allSubscribed) {
    toast(tr('subscriptionVerified'));
    render();
  } else {
    toast(tr('subscribeFirst'));
  }
};

window.shareRef = () => {
  const link = state.refLink;
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(tr('shareRefText'))}`);
  } else {
    copyText(link);
  }
};

window.showAdmin = async () => {
  state.adminTab = 'stats';
  await window.setAdminTab('stats');
};

window.closeAdmin = () => render();

function renderAdmin() {
  const tabs = ['stats','users','promos','tasks','channels','deposits','withdraws','settings','adsgram'];
  const labels = {
    stats: tr('stats'), users: tr('users'), promos: tr('promos'), tasks: tr('tasks'),
    channels: tr('channels'), deposits: tr('deposits'), withdraws: tr('withdraws'), settings: tr('settings'),
    adsgram: tr('adsgram')
  };
  return `
    <div class="admin-panel">
      <div class="admin-head">
        <button onclick="window.closeAdmin()">← ${tr('back')}</button>
        <h2>👑 ${tr('admin')}</h2>
      </div>
      <div class="admin-tabs">
        ${tabs.map(t =>
          `<button class="${state.adminTab === t ? 'active' : ''}" onclick="window.setAdminTab('${t}')">${labels[t]}</button>`
        ).join('')}
      </div>
      <div class="admin-body">${renderAdminTab()}</div>
    </div>
  `;
}

window.setAdminTab = async (tab) => {
  state.adminTab = tab;
  if (tab === 'stats') state.adminData.stats = await api('/admin/stats');
  if (tab === 'channels') state.adminData.channels = (await api('/admin/channels')).channels;
  if (tab === 'promos') state.adminData.promos = (await api('/admin/promos')).promos;
  if (tab === 'tasks') state.adminData.tasks = (await api('/admin/tasks')).tasks;
  if (tab === 'deposits') state.adminData.deposits = (await api('/admin/deposits')).deposits;
  if (tab === 'withdraws') state.adminData.withdrawals = (await api('/admin/withdrawals')).withdrawals;
  if (tab === 'users') state.adminData.users = (await api('/admin/users')).users;
  document.getElementById('app').innerHTML = renderAdmin();
};

function renderAdminTab() {
  const d = state.adminData;
  switch (state.adminTab) {
    case 'stats':
      if (!d.stats) return '<div class="empty">Loading...</div>';
      const s = d.stats.stats;
      return `
        <div class="glass admin-stat shine">
          <p>${tr('totalUsers')}: <b>${s.users}</b></p>
          <p>Total MN: <b>${fmt(s.totalMn, 0)}</b></p>
          <p>Total Gram: <b>${fmt(s.totalGram, 4)}</b></p>
          <p>Deposits TON: <b>${fmt(s.deposits, 4)}</b></p>
          <p>${tr('hotWallet')}: <b>${fmt(d.stats.hotBalance, 4)} TON</b></p>
        </div>
        <textarea id="broadcastText" class="input" placeholder="${tr('broadcast')}"></textarea>
        <button class="btn-primary" onclick="window.doBroadcast()">${tr('sendBroadcast')}</button>
      `;
    case 'users':
      const users = d.users || [];
      return `
        <p class="hint admin-hint">${tr('balanceHint')}</p>
        <input id="userSearch" class="input" placeholder="${tr('searchUser')}" value="${state.userSearch || ''}" />
        <button class="btn-sm" onclick="window.searchUsers()">Search</button>
        <div class="user-list">
          ${users.map(u => `
            <div class="glass user-row ${u.banned ? 'banned-row' : ''}">
              <div>
                <b>${escapeHtml(u.firstName || u.username || u.telegramId)}</b>
                <small>ID: ${u.telegramId} · ${u.banned ? tr('bannedLabel') : tr('active')}</small>
                <small class="balance-line">MN: <b>${fmt(u.mnBalance,0)}</b> · Gram: <b>${fmt(u.gramBalance,4)}</b></small>
              </div>
              <div class="user-actions">
                ${u.banned
                  ? `<button class="btn-sm" onclick="window.adminUnban('${u.telegramId}')">${tr('unban')}</button>`
                  : `<button class="btn-sm ban-btn" onclick="window.adminBan('${u.telegramId}')">${tr('ban')}</button>`
                }
              </div>
            </div>
            <div class="glass balance-edit">
              <div class="balance-quick">
                <button class="btn-sm add-btn" onclick="window.adminBalanceDelta('${u.telegramId}', 50, 0)">+50 MN</button>
                <button class="btn-sm add-btn" onclick="window.adminBalanceDelta('${u.telegramId}', 100, 0)">+100 MN</button>
                <button class="btn-sm remove-btn" onclick="window.adminBalanceDelta('${u.telegramId}', -50, 0)">−50 MN</button>
                <button class="btn-sm add-btn" onclick="window.adminBalanceDelta('${u.telegramId}', 0, 1)">+1 Gram</button>
                <button class="btn-sm remove-btn" onclick="window.adminBalanceDelta('${u.telegramId}', 0, -1)">−1 Gram</button>
              </div>
              <div class="input-row">
                <input id="mn_${u.telegramId}" class="input-sm" placeholder="${tr('mnAmount')}" type="number" />
                <input id="gram_${u.telegramId}" class="input-sm" placeholder="${tr('gramAmount')}" type="number" step="0.001" />
                <button class="btn-primary btn-sm" onclick="window.adminBalance('${u.telegramId}')">${tr('apply')}</button>
              </div>
            </div>
          `).join('') || '<div class="empty">No users</div>'}
        </div>
      `;
    case 'deposits':
      return (d.deposits || []).map(dep => `
        <div class="glass dep-row">${dep.user_id} · ${fmt(dep.amount_ton,4)} TON → ${fmt(dep.amount_mn,0)} MN</div>
      `).join('') || '<div class="empty">No deposits</div>';
    case 'withdraws':
      return (d.withdrawals || []).map(w => `
        <div class="glass dep-row withdraw-row">
          <div><b>#${w.id}</b> · <code>${w.user_id}</code> · <b>${fmt(w.amount_gram, 4)} Gram</b> · ${w.status}</div>
          <div class="mono wallet-addr">${w.wallet || '—'}</div>
          ${w.status === 'pending' ? `
            <div class="withdraw-actions">
              <button class="btn-primary" onclick="window.completeWithdraw(${w.id})">✓ ${tr('markSent')}</button>
              <button class="btn-secondary" onclick="window.rejectWithdraw(${w.id})">✗ ${tr('reject')}</button>
            </div>
          ` : ''}
        </div>
      `).join('') || '<div class="empty">No withdrawals</div>';
    case 'channels':
      return `
        <input id="chTitle" class="input" placeholder="Channel title" />
        <input id="chUsername" class="input" placeholder="@username" />
        <input id="chUrl" class="input" placeholder="https://t.me/..." />
        <button class="btn-primary" onclick="window.addChannel()">Add Channel</button>
        ${(d.channels || []).map(c => `
          <div class="glass">${c.title} — ${c.username}
            <button onclick="window.delChannel(${c.id})">🗑</button>
          </div>
        `).join('')}
      `;
    case 'promos':
      return `
        <div class="glass shine admin-form">
          <h4>${tr('createPromoAdmin')}</h4>
          <input id="apCode" class="input" placeholder="Code" />
          <input id="apMn" class="input" placeholder="MN reward" type="number" />
          <input id="apGram" class="input" placeholder="Gram reward" type="number" />
          <input id="apUses" class="input" placeholder="Max uses" type="number" />
          <button class="btn-primary" onclick="window.addAdminPromo()">Create</button>
        </div>
        ${(d.promos || []).map(p => `
          <div class="glass task-admin-row">${p.code} — ${p.reward_mn}MN ${p.reward_gram}G (${p.used_count}/${p.max_uses})
            <button onclick="window.delPromo(${p.id})">🗑</button>
          </div>
        `).join('')}
      `;
    case 'tasks':
      return `
        <div class="glass shine admin-form">
          <input id="tTitle" class="input" placeholder="Task title" />
          <input id="tDesc" class="input" placeholder="Description (optional)" />
          <select id="tType" class="input" onchange="window.onTaskTypeChange()">
            <option value="channel">📢 Telegram Channel</option>
            <option value="group">👥 Telegram Group</option>
            <option value="bot">🤖 Telegram Bot</option>
            <option value="youtube">▶️ YouTube</option>
            <option value="twitter">𝕏 Twitter / X</option>
            <option value="link">🔗 External Link</option>
          </select>
          <input id="tUrl" class="input" placeholder="Open URL (t.me/... or https://...)" />
          <input id="tChatId" class="input" placeholder="@username or chat id (for verify)" />
          <input id="tMn" class="input" placeholder="MN reward" type="number" />
          <label id="tVerifyWrap" class="checkbox-row">
            <input type="checkbox" id="tVerify" checked />
            <span id="tVerifyLabel">Verify membership after join</span>
          </label>
          <label id="tVerifyRefWrap" class="checkbox-row" style="display:none">
            <input type="checkbox" id="tVerifyRef" />
            <span>User pastes THEIR referral link from the task bot (/ref) — not Minex bot</span>
          </label>
          <p class="hint" id="tVerifyHint">Bot must be admin in the channel/group to verify</p>
          <button class="btn-primary" onclick="window.addAdminTask()">Add Task</button>
        </div>
        ${(d.tasks || []).map(t => `
          <div class="glass task-admin-row">
            <div><b>${t.title}</b> · ${t.type} · +${t.reward_mn} MN${Number(t.verify) ? ' · verify' : ''}${Number(t.verify_referral) ? ' · ref' : ''}</div>
            <button onclick="window.delTask(${t.id})">🗑</button>
          </div>
        `).join('')}
      `;
    case 'settings':
      return `
        <input id="sDepositRate" class="input" placeholder="MN per TON" value="${state.settings.depositRateMn}" />
        <input id="sMineRate" class="input" placeholder="Gram per 1000 MN / 24h" value="${state.settings.dailyMineRate}" />
        <input id="sRefBonus" class="input" placeholder="Referral bonus MN" value="${state.settings.referralBonus}" />
        <input id="sRefPct" class="input" placeholder="Referral %" value="${state.settings.referralPercent}" />
        <button class="btn-primary" onclick="window.saveSettings()">Save Settings</button>
      `;
    case 'adsgram':
      const adsOn = state.settings.adsgramEnabled;
      return `
        <div class="glass shine admin-form adsgram-admin">
          <h4>📺 ${tr('adsgramTitle')}</h4>
          <p class="hint">${tr('adsgramBlockId')}: <b>${state.settings.adsgramBlockId || '44132'}</b></p>
          <div class="adsgram-status ${adsOn ? 'on' : 'off'}">
            <span class="dot"></span>
            <span>${adsOn ? tr('adsgramStatusOn') : tr('adsgramStatusOff')}</span>
          </div>
          <p class="hint">${tr('adsgramHint')}</p>
          <button class="btn-primary ${adsOn ? 'adsgram-off-btn' : 'adsgram-on-btn'}" onclick="window.toggleAdsgram()">
            ${adsOn ? `⏸ ${tr('adsgramDisable')}` : `▶ ${tr('adsgramEnable')}`}
          </button>
        </div>
      `;
    default: return '';
  }
}

window.doBroadcast = async () => {
  const text = document.getElementById('broadcastText').value;
  await api('/admin/broadcast', { method: 'POST', body: JSON.stringify({ text }) });
  toast('Broadcast sent!');
};

window.addChannel = async () => {
  await api('/admin/channels', {
    method: 'POST',
    body: JSON.stringify({
      title: document.getElementById('chTitle').value,
      username: document.getElementById('chUsername').value,
      url: document.getElementById('chUrl').value
    })
  });
  await window.setAdminTab('channels');
};

window.delChannel = async (id) => {
  await api(`/admin/channels/${id}`, { method: 'DELETE' });
  await window.setAdminTab('channels');
};

window.addAdminPromo = async () => {
  await api('/admin/promos', {
    method: 'POST',
    body: JSON.stringify({
      code: document.getElementById('apCode').value,
      rewardMn: document.getElementById('apMn').value,
      rewardGram: document.getElementById('apGram').value,
      maxUses: document.getElementById('apUses').value
    })
  });
  await window.setAdminTab('promos');
};

window.delPromo = async (id) => {
  await api(`/admin/promos/${id}`, { method: 'DELETE' });
  await window.setAdminTab('promos');
};

window.addAdminTask = async () => {
  const type = document.getElementById('tType').value;
  await api('/admin/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title: document.getElementById('tTitle').value,
      description: document.getElementById('tDesc').value,
      type,
      url: document.getElementById('tUrl').value,
      chatId: document.getElementById('tChatId').value,
      rewardMn: document.getElementById('tMn').value,
      verify: document.getElementById('tVerify').checked,
      verifyReferral: type === 'bot' && document.getElementById('tVerifyRef').checked
    })
  });
  await window.setAdminTab('tasks');
  toast('Task added!');
};

window.onTaskTypeChange = () => {
  const type = document.getElementById('tType')?.value;
  const hint = document.getElementById('tVerifyHint');
  const chat = document.getElementById('tChatId');
  const verifyWrap = document.getElementById('tVerifyWrap');
  const verifyRefWrap = document.getElementById('tVerifyRefWrap');
  const verifyLabel = document.getElementById('tVerifyLabel');
  if (!hint) return;
  if (type === 'channel' || type === 'group') {
    hint.textContent = 'Bot must be admin — users join then Verify';
    if (chat) chat.placeholder = '@channel or @group (required for verify)';
    if (verifyWrap) verifyWrap.style.display = '';
    if (verifyRefWrap) verifyRefWrap.style.display = 'none';
    if (verifyLabel) verifyLabel.textContent = 'Verify membership after join';
    const v = document.getElementById('tVerify');
    if (v) v.checked = true;
  } else if (type === 'bot') {
    hint.textContent = 'Open URL = task bot link. Chat ID = @TaskBot username (required for ref verify)';
    if (chat) chat.placeholder = '@TaskBot username (required for ref link verify)';
    if (verifyWrap) verifyWrap.style.display = '';
    if (verifyRefWrap) verifyRefWrap.style.display = '';
    if (verifyLabel) verifyLabel.textContent = 'Verify membership (if chat id set)';
  } else {
    hint.textContent = 'External link — user opens then claims';
    if (verifyWrap) verifyWrap.style.display = 'none';
    if (verifyRefWrap) verifyRefWrap.style.display = 'none';
  }
};

window.delTask = async (id) => {
  await api(`/admin/tasks/${id}`, { method: 'DELETE' });
  await window.setAdminTab('tasks');
};

window.saveSettings = async () => {
  await api('/admin/settings', {
    method: 'POST',
    body: JSON.stringify({
      depositRateMn: document.getElementById('sDepositRate').value,
      dailyMineRate: document.getElementById('sMineRate').value,
      referralBonus: document.getElementById('sRefBonus').value,
      referralPercent: document.getElementById('sRefPct').value
    })
  });
  await refreshUser();
  toast('Saved!');
};

window.completeWithdraw = async (id) => {
  await api(`/admin/withdrawals/${id}/complete`, { method: 'POST', body: '{}' });
  toast(tr('markSent'));
  await window.setAdminTab('withdraws');
};

window.rejectWithdraw = async (id) => {
  await api(`/admin/withdrawals/${id}/reject`, { method: 'POST', body: '{}' });
  toast(tr('reject'));
  await window.setAdminTab('withdraws');
};

window.toggleAdsgram = async () => {
  try {
    const enabled = !state.settings.adsgramEnabled;
    const data = await api('/admin/adsgram', {
      method: 'POST',
      body: JSON.stringify({ enabled })
    });
    state.settings = data.settings;
    toast(enabled ? tr('adsgramEnabledToast') : tr('adsgramDisabledToast'));
    document.getElementById('app').innerHTML = renderAdmin();
  } catch (e) {
    toast(e.message);
  }
};

window.searchUsers = async () => {
  state.userSearch = document.getElementById('userSearch')?.value || '';
  const q = state.userSearch ? `?q=${encodeURIComponent(state.userSearch)}` : '';
  state.adminData.users = (await api(`/admin/users${q}`)).users;
  document.getElementById('app').innerHTML = renderAdmin();
};

window.adminBan = async (id) => {
  await api('/admin/users/ban', { method: 'POST', body: JSON.stringify({ telegramId: id }) });
  await window.setAdminTab('users');
  toast('Banned');
};

window.adminUnban = async (id) => {
  await api('/admin/users/unban', { method: 'POST', body: JSON.stringify({ telegramId: id }) });
  await window.setAdminTab('users');
  toast('Unbanned');
};

window.adminBalance = async (id) => {
  const mn = document.getElementById(`mn_${id}`)?.value;
  const gram = document.getElementById(`gram_${id}`)?.value;
  if (!mn && !gram) return toast(tr('enterAmount'));
  try {
    const data = await api('/admin/users/balance', {
      method: 'POST',
      body: JSON.stringify({ telegramId: id, mnDelta: Number(mn || 0), gramDelta: Number(gram || 0) })
    });
    toast(tr('balanceUpdated'));
    state.adminData.users = (await api(`/admin/users${state.userSearch ? '?q=' + encodeURIComponent(state.userSearch) : ''}`)).users;
    document.getElementById('app').innerHTML = renderAdmin();
  } catch (e) { toast(e.message); }
};

window.adminBalanceDelta = async (id, mnDelta, gramDelta) => {
  try {
    await api('/admin/users/balance', {
      method: 'POST',
      body: JSON.stringify({ telegramId: id, mnDelta, gramDelta })
    });
    toast(tr('balanceUpdated'));
    state.adminData.users = (await api(`/admin/users${state.userSearch ? '?q=' + encodeURIComponent(state.userSearch) : ''}`)).users;
    document.getElementById('app').innerHTML = renderAdmin();
  } catch (e) { toast(e.message); }
};

init();
