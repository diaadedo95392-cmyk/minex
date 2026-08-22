import { TonConnectUI } from '@tonconnect/ui';
import { t, LANGS, isRtl } from './i18n.js';

const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  tg.setHeaderColor('#0a0a12');
  tg.setBackgroundColor('#0a0a12');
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
        toast('Wallet connected!');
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
  tasks: [],
  channels: [],
  allSubscribed: true,
  myPromos: [],
  adminData: {},
  lang: 'en',
  userSearch: ''
};

function tr(key) {
  return t(key, state.lang);
}

function getTelegramId() {
  return tg?.initDataUnsafe?.user?.id ? String(tg.initDataUnsafe.user.id) : '7540135158';
}

function getUserInfo() {
  const u = tg?.initDataUnsafe?.user;
  return {
    telegramId: getTelegramId(),
    username: u?.username || '',
    firstName: u?.first_name || 'User',
    initData: tg?.initData || ''
  };
}

async function api(path, opts = {}) {
  const info = getUserInfo();
  const headers = {
    'Content-Type': 'application/json',
    'x-telegram-id': info.telegramId,
    'x-telegram-init-data': info.initData
  };
  const res = await fetch(`/api${path}`, { ...opts, headers: { ...headers, ...opts.headers } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function fmt(n, d = 4) {
  return Number(n || 0).toFixed(d).replace(/\.?0+$/, match => match === '.' ? '' : match.replace(/0+$/, '').replace(/\.$/, ''));
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => toast('Copied!'));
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
  if (diff <= 0) return 'Ready';
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  return `${h}h ${m}m ${s}s`;
}

async function init() {
  try {
    const info = getUserInfo();
    let referrerId = null;
    const startParam = tg?.initDataUnsafe?.start_param;
    if (startParam?.startsWith('ref')) {
      referrerId = startParam.replace('ref', '');
    }
    const data = await api('/auth', {
      method: 'POST',
      body: JSON.stringify({
        telegramId: info.telegramId,
        username: info.username,
        firstName: info.firstName,
        referrerId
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
    btn.textContent = ui.connected || state.user?.walletAddress ? 'Manage / Change Wallet' : 'Connect Wallet';
    btn.onclick = async () => {
      try {
        if (ui.connected) {
          await ui.openModal();
        } else {
          await ui.openModal();
        }
      } catch (e) {
        toast(e.message || 'Wallet connection failed');
      }
    };
    el.appendChild(btn);
  } catch (e) {
    el.innerHTML = `<p class="hint">Could not load TonConnect. Use manual address:</p>
      <input type="text" id="walletAddr" class="input" placeholder="UQ... wallet address" />
      <button class="btn-primary" onclick="window.connectWalletManual()">Save Address</button>`;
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
      <h2>Subscribe Required</h2>
      <p>Join these channels to access Minex</p>
      <div class="gate-list">
        ${state.channels.map(ch => `
          <a href="${ch.url}" target="_blank" class="gate-channel ${ch.subscribed ? 'done' : ''}">
            ${ch.subscribed ? '✅' : '📢'} ${ch.title}
          </a>
        `).join('')}
      </div>
      <button class="btn-primary" onclick="window.checkSubs()">Check Subscription</button>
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
  const next = u.lastMineAt ? u.lastMineAt + 86400 : 0;
  const now = Math.floor(Date.now() / 1000);
  const canClaim = u.mnBalance > 0 && (!u.lastMineAt || now >= next);
  const onCooldown = u.mnBalance > 0 && u.lastMineAt && now < next;
  const noBalance = u.mnBalance <= 0;
  const perThousand = state.settings.dailyMinePerMn || 1000;
  const rate = state.settings.dailyMineRate;

  let actionBtn = '';
  if (noBalance) {
    actionBtn = `<button class="btn-claim btn-tasks" onclick="window.goToTasks()">
      📋 Complete Tasks to Earn MN
    </button>
    <p class="mine-hint">Earn MN from tasks, referrals & promo codes — then claim daily Gram rewards</p>`;
  } else if (onCooldown) {
    actionBtn = `<button class="btn-claim disabled" disabled>
      ⏳ Next claim in ${timeLeft(next)}
    </button>
    <p class="mine-hint">Come back every 24h to collect your daily reward</p>`;
  } else {
    actionBtn = `<button class="btn-claim" onclick="window.claimMine()">
      ⛏️ Claim Daily Reward
    </button>
    <p class="mine-hint">Tap to collect — resets every 24 hours</p>`;
  }

  const particles = Array.from({ length: 12 }, (_, i) =>
    `<span class="particle" style="--i:${i}"></span>`
  ).join('');

  return `
    <div class="balance-card glass shine">
      <div class="balance-row">
        <div class="balance-item">
          <span class="label">MN Balance</span>
          <span class="value cyan">${fmt(u.mnBalance, 2)}</span>
        </div>
        <div class="divider"></div>
        <div class="balance-item">
          <span class="label">Gram Balance</span>
          <span class="value purple">${fmt(u.gramBalance, 4)}</span>
        </div>
      </div>
    </div>
    <div class="mine-card glass shine ${noBalance ? 'mine-empty' : 'mining-active'}">
      <div class="mine-orbit ${noBalance ? 'paused' : onCooldown ? 'cooldown' : 'active'}">
        <div class="orbit-ring r1"></div>
        <div class="orbit-ring r2"></div>
        <div class="orbit-core">
          <div class="core-glow"></div>
          <div class="mine-rate">${noBalance ? '—' : fmt(u.dailyReward, 4)}</div>
          <div class="mine-label">${noBalance ? 'No MN yet' : 'Gram / 24h'}</div>
        </div>
        ${!noBalance ? `<div class="particles">${particles}</div>` : ''}
      </div>
      <p class="mine-info">${rate} Gram every 24h per <b>${perThousand} MN</b></p>
      ${actionBtn}
    </div>
  `;
}

function taskTypeMeta(type) {
  const map = {
    channel: { icon: '📢', label: 'Channel' },
    group: { icon: '👥', label: 'Group' },
    bot: { icon: '🤖', label: 'Bot' },
    youtube: { icon: '▶️', label: 'YouTube' },
    twitter: { icon: '𝕏', label: 'Twitter' },
    link: { icon: '🔗', label: 'Link' }
  };
  return map[type] || map.link;
}

function renderTasks() {
  if (!state.tasks.length) return '<div class="empty glass">No tasks yet — check back soon</div>';
  return state.tasks.map(t => {
    const meta = taskTypeMeta(t.type);
    const done = Number(t.completed) === 1;
    const needsVerify = t.verify || ['channel', 'group'].includes(t.type);
    return `
      <div class="task-card glass shine ${done ? 'done' : ''}">
        <div class="task-head">
          <div>
            <span class="task-type">${meta.icon} ${meta.label}</span>
            <h3>${t.title}</h3>
          </div>
          <span class="reward">+${t.reward_mn} MN</span>
        </div>
        ${t.description ? `<p>${t.description}</p>` : ''}
        <div class="task-actions">
          ${t.url && !done ? `<a href="${t.url}" target="_blank" class="btn-open" onclick="window.openTaskLink(event, '${t.url}')">Open</a>` : ''}
          ${done
            ? `<button class="btn-sm done" disabled>✅ Done</button>`
            : `<button class="btn-sm verify" onclick="window.completeTask(${t.id})">${needsVerify ? 'Verify' : 'Claim'}</button>`
          }
        </div>
      </div>
    `;
  }).join('');
}

function renderWallet() {
  const u = state.user;
  const subs = [
    { id: 'connect', label: 'Connect' },
    { id: 'deposit', label: 'Deposit' },
    { id: 'withdraw', label: 'Withdraw' }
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
      <h3>📥 Deposit TON</h3>
      <p class="hint">Send TON with your unique memo. Auto-credited in seconds.</p>
      <div class="field">
        <label>Address</label>
        <div class="copy-field" onclick="copyText('${addr}')">
          <code>${addr}</code><span>📋</span>
        </div>
      </div>
      <div class="field">
        <label>Your Memo (required)</label>
        <div class="copy-field highlight" onclick="copyText('${u.depositMemo}')">
          <code>${u.depositMemo}</code><span>📋</span>
        </div>
      </div>
      <p class="rate">Rate: 1 TON = ${state.settings.depositRateMn} MN</p>
    </div>
  `;
}

function renderWithdraw(u) {
  const connected = !!u.walletAddress;
  return `
    <div class="wallet-card glass shine">
      <h3>💰 Withdraw Gram</h3>
      ${connected
        ? `<div class="connected-box">
            <span class="dot"></span>
            <div>
              <small>Withdraw to</small>
              <code>${shortAddr(u.walletAddress)}</code>
            </div>
          </div>
          <div class="balance-sm">Available: <b>${fmt(u.gramBalance, 4)} Gram</b></div>
          <input type="number" id="withdrawAmt" class="input" placeholder="Amount in Gram" step="0.001" min="${state.settings.minWithdrawGram}" />
          <button class="btn-primary" onclick="window.doWithdraw()">Withdraw Now</button>
          <p class="rate">Sent directly to your connected wallet · Min ${state.settings.minWithdrawGram} Gram</p>`
        : `<p class="hint">Connect your TON wallet first — then enter amount and withdraw.</p>
          <button class="btn-claim" onclick="window.setWalletSub('connect')">🔗 Connect Wallet</button>`
      }
    </div>
  `;
}

function renderConnect(u) {
  return `
    <div class="wallet-card glass shine connect-card">
      <h3>🔗 Connect Wallet</h3>
      <p class="hint">Official TonConnect — TON Keeper, Telegram Wallet & more</p>
      ${u.walletAddress
        ? `<div class="connected-box">
            <span class="dot"></span>
            <div>
              <small>Connected</small>
              <code>${shortAddr(u.walletAddress)}</code>
            </div>
          </div>`
        : `<p class="connect-lead">Link your wallet once — withdrawals go there automatically</p>`
      }
      <div id="ton-connect-button" class="ton-connect-wrap"></div>
      ${u.walletAddress
        ? `<button class="btn-sm disconnect-btn" onclick="window.disconnectWallet()">Disconnect</button>`
        : ''
      }
    </div>
  `;
}

function renderReferrals() {
  return `
    <div class="wallet-card glass">
      <h3>👥 Referral Program</h3>
      <div class="ref-stats">
        <div><span>${state.refStats.count || 0}</span><small>Referrals</small></div>
        <div><span>${fmt(state.refStats.earnedMn || 0, 0)}</span><small>MN earned</small></div>
        <div><span>${fmt(state.refStats.earnedGram || 0, 4)}</span><small>Gram earned</small></div>
      </div>
      <p class="hint">Earn <b>${state.settings.referralBonus} MN</b> per signup + <b>${state.settings.referralPercent}%</b> of their daily mining</p>
      <div class="copy-field" onclick="copyText('${state.refLink}')">
        <code>${state.refLink || 'Loading...'}</code><span>📋</span>
      </div>
      <button class="btn-sm" onclick="window.shareRef()">Share Link</button>
    </div>
    ${state.referrals.length ? state.referrals.map(r => `
      <div class="ref-item glass">${r.firstName || r.username || r.telegramId} — ${fmt(r.mnBalance, 0)} MN</div>
    `).join('') : '<div class="empty">No referrals yet — share your link!</div>'}
  `;
}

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
    toast(tr('settingsTitle') + ' ✓');
    render();
  } catch (e) { toast(e.message); }
};

function renderPromo() {
  const bal = state.user?.mnBalance || 0;
  return `
    <div class="wallet-card glass shine">
      <h3>🎁 ${tr('usePromo')}</h3>
      <input type="text" id="promoCode" class="input" placeholder="Enter code" />
      <button class="btn-primary" onclick="window.usePromo()">${tr('claimReward')}</button>
    </div>
    <div class="wallet-card glass shine">
      <h3>🎫 ${tr('createPromo')}</h3>
      <p class="hint">${tr('yourBalance')} <b class="cyan">${fmt(bal, 2)} MN</b></p>
      <input type="text" id="newPromoCode" class="input" placeholder="Code name" />
      <input type="number" id="newPromoAmt" class="input" placeholder="MN per person" min="1" step="1" oninput="window.updatePromoCost()" />
      <input type="number" id="newPromoUses" class="input" placeholder="People" min="1" step="1" oninput="window.updatePromoCost()" />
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

window.claimMine = async () => {
  if (state.user.mnBalance <= 0) {
    window.goToTasks();
    return;
  }
  try {
    const data = await api('/mine', { method: 'POST', body: '{}' });
    state.user = data.user;
    toast(`+${fmt(data.reward, 4)} Gram claimed!`);
    render();
  } catch (e) {
    if (e.message?.toLowerCase().includes('task')) window.goToTasks();
    else toast(e.message);
  }
};

window.goToTasks = async () => {
  state.tab = 'tasks';
  await loadTasks();
  render();
  toast('Complete tasks to earn MN!');
};

window.doWithdraw = async () => {
  if (!state.user?.walletAddress) {
    state.walletSub = 'connect';
    render();
    toast('Connect wallet first');
    return;
  }
  const amt = document.getElementById('withdrawAmt').value;
  if (!amt || Number(amt) <= 0) {
    toast('Enter amount');
    return;
  }
  try {
    const data = await api('/withdraw', { method: 'POST', body: JSON.stringify({ amount: Number(amt) }) });
    state.user = data.user;
    toast('Withdrawal sent to your wallet!');
    render();
  } catch (e) { toast(e.message); }
};

window.connectWalletManual = async () => {
  const addr = document.getElementById('walletAddr')?.value?.trim();
  if (!addr) return toast('Enter wallet address');
  try {
    const data = await api('/wallet/connect', { method: 'POST', body: JSON.stringify({ address: addr }) });
    state.user = data.user;
    toast('Wallet connected!');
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
    toast('Wallet disconnected');
  } catch (e) { toast(e.message); }
};

window.connectWallet = window.connectWalletManual;

window.usePromo = async () => {
  const code = document.getElementById('promoCode').value.trim();
  try {
    const data = await api('/promo/use', { method: 'POST', body: JSON.stringify({ code }) });
    state.user = data.user;
    toast(`Claimed! +${data.rewardMn} MN`);
    render();
  } catch (e) { toast(e.message); }
};

window.createPromo = async () => {
  const code = document.getElementById('newPromoCode').value.trim();
  const rewardMn = Number(document.getElementById('newPromoAmt').value);
  const maxUses = Number(document.getElementById('newPromoUses').value);
  if (!code || !rewardMn || !maxUses) {
    toast('Fill code, MN amount, and people count');
    return;
  }
  const total = rewardMn * maxUses;
  if (total > (state.user?.mnBalance || 0)) {
    toast(`Need ${total} MN (you have ${fmt(state.user.mnBalance, 2)})`);
    return;
  }
  try {
    const data = await api('/promo/create', {
      method: 'POST',
      body: JSON.stringify({ code, rewardMn, maxUses })
    });
    state.user = data.user;
    state.myPromos = data.promos;
    toast(`Promo created! Locked ${data.totalCost} MN`);
    render();
  } catch (e) { toast(e.message); }
};

window.updatePromoCost = () => {
  const amt = Number(document.getElementById('newPromoAmt')?.value) || 0;
  const uses = Number(document.getElementById('newPromoUses')?.value) || 0;
  const el = document.getElementById('promoCostPreview');
  if (!el) return;
  const total = amt * uses;
  const ok = total > 0 && total <= (state.user?.mnBalance || 0);
  el.textContent = total > 0 ? `Total cost: ${total} MN` : 'Total cost: —';
  el.style.color = ok || total === 0 ? '' : '#ff6b8a';
};

window.openTaskLink = (e, url) => {
  e.preventDefault();
  if (tg?.openLink) tg.openLink(url);
  else if (tg?.openTelegramLink && url.includes('t.me')) tg.openTelegramLink(url);
  else window.open(url, '_blank');
};

window.completeTask = async (id) => {
  try {
    const data = await api('/tasks/complete', { method: 'POST', body: JSON.stringify({ taskId: id }) });
    state.user = data.user;
    toast(`Verified! +${data.rewardMn} MN`);
    await loadTasks();
    render();
  } catch (e) { toast(e.message); }
};

window.checkSubs = async () => {
  await loadChannels();
  render();
};

window.shareRef = () => {
  const link = state.refLink;
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=Join Minex and earn MN!`);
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
  const tabs = ['stats','users','promos','tasks','channels','deposits','withdraws','settings'];
  const labels = {
    stats: tr('stats'), users: tr('users'), promos: tr('promos'), tasks: tr('tasks'),
    channels: tr('channels'), deposits: tr('deposits'), withdraws: tr('withdraws'), settings: tr('settings')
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
        <input id="userSearch" class="input" placeholder="${tr('searchUser')}" value="${state.userSearch || ''}" />
        <button class="btn-sm" onclick="window.searchUsers()">Search</button>
        <div class="user-list">
          ${users.map(u => `
            <div class="glass user-row ${u.banned ? 'banned-row' : ''}">
              <div>
                <b>${u.firstName || u.username || u.telegramId}</b>
                <small>ID: ${u.telegramId} · ${u.banned ? tr('bannedLabel') : tr('active')}</small>
                <small>MN: ${fmt(u.mnBalance,0)} · Gram: ${fmt(u.gramBalance,4)}</small>
              </div>
              <div class="user-actions">
                ${u.banned
                  ? `<button class="btn-sm" onclick="window.adminUnban('${u.telegramId}')">${tr('unban')}</button>`
                  : `<button class="btn-sm ban-btn" onclick="window.adminBan('${u.telegramId}')">${tr('ban')}</button>`
                }
              </div>
            </div>
            <div class="glass balance-edit">
              <input id="mn_${u.telegramId}" class="input-sm" placeholder="${tr('mnAmount')}" type="number" />
              <input id="gram_${u.telegramId}" class="input-sm" placeholder="${tr('gramAmount')}" type="number" step="0.001" />
              <button class="btn-sm" onclick="window.adminBalance('${u.telegramId}')">${tr('apply')}</button>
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
        <div class="glass dep-row">${w.user_id} · ${fmt(w.amount_gram,4)} G · ${w.status}</div>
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
          <p class="hint" id="tVerifyHint">Bot must be admin in the channel/group to verify</p>
          <button class="btn-primary" onclick="window.addAdminTask()">Add Task</button>
        </div>
        ${(d.tasks || []).map(t => `
          <div class="glass task-admin-row">
            <div><b>${t.title}</b> · ${t.type} · +${t.reward_mn} MN</div>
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
  await api('/admin/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title: document.getElementById('tTitle').value,
      description: document.getElementById('tDesc').value,
      type: document.getElementById('tType').value,
      url: document.getElementById('tUrl').value,
      chatId: document.getElementById('tChatId').value,
      rewardMn: document.getElementById('tMn').value,
      verify: ['channel', 'group'].includes(document.getElementById('tType').value)
    })
  });
  await window.setAdminTab('tasks');
  toast('Task added!');
};

window.onTaskTypeChange = () => {
  const type = document.getElementById('tType')?.value;
  const hint = document.getElementById('tVerifyHint');
  const chat = document.getElementById('tChatId');
  if (!hint) return;
  if (type === 'channel' || type === 'group') {
    hint.textContent = 'Bot must be admin — users Verify after joining';
    if (chat) chat.placeholder = '@channel or @group (required for verify)';
  } else if (type === 'bot') {
    hint.textContent = 'User opens bot link then claims reward';
  } else {
    hint.textContent = 'External link — user opens then claims';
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
  await api('/admin/users/balance', {
    method: 'POST',
    body: JSON.stringify({ telegramId: id, mnDelta: Number(mn || 0), gramDelta: Number(gram || 0) })
  });
  await window.setAdminTab('users');
  toast('Balance updated');
};

init();
