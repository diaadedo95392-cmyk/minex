(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const s of document.querySelectorAll('link[rel="modulepreload"]'))o(s);new MutationObserver(s=>{for(const r of s)if(r.type==="childList")for(const u of r.addedNodes)u.tagName==="LINK"&&u.rel==="modulepreload"&&o(u)}).observe(document,{childList:!0,subtree:!0});function n(s){const r={};return s.integrity&&(r.integrity=s.integrity),s.referrerPolicy&&(r.referrerPolicy=s.referrerPolicy),s.crossOrigin==="use-credentials"?r.credentials="include":s.crossOrigin==="anonymous"?r.credentials="omit":r.credentials="same-origin",r}function o(s){if(s.ep)return;s.ep=!0;const r=n(s);fetch(s.href,r)}})();var v;const i=(v=window.Telegram)==null?void 0:v.WebApp;i&&(i.ready(),i.expand(),i.setHeaderColor("#0a0a12"),i.setBackgroundColor("#0a0a12"));const a={user:null,isAdmin:!1,settings:{},tab:"mine",walletSub:"deposit",adminTab:"stats",referrals:[],refStats:{},refLink:"",tasks:[],channels:[],allSubscribed:!0,myPromos:[],adminData:{}};function k(){var e,t;return(t=(e=i==null?void 0:i.initDataUnsafe)==null?void 0:e.user)!=null&&t.id?String(i.initDataUnsafe.user.id):"7540135158"}function y(){var t;const e=(t=i==null?void 0:i.initDataUnsafe)==null?void 0:t.user;return{telegramId:k(),username:(e==null?void 0:e.username)||"",firstName:(e==null?void 0:e.first_name)||"User",initData:(i==null?void 0:i.initData)||""}}async function l(e,t={}){const n=y(),o={"Content-Type":"application/json","x-telegram-id":n.telegramId,"x-telegram-init-data":n.initData},s=await fetch(`/api${e}`,{...t,headers:{...o,...t.headers}}),r=await s.json();if(!s.ok)throw new Error(r.error||"Request failed");return r}function c(e,t=4){return Number(e||0).toFixed(t).replace(/\.?0+$/,n=>n==="."?"":n.replace(/0+$/,"").replace(/\.$/,""))}function T(e){navigator.clipboard.writeText(e).then(()=>d("Copied!"))}function d(e){const t=document.createElement("div");t.className="toast",t.textContent=e,document.body.appendChild(t),setTimeout(()=>t.remove(),2500)}function M(e){const t=e-Math.floor(Date.now()/1e3);if(t<=0)return"Ready";const n=Math.floor(t/3600),o=Math.floor(t%3600/60),s=t%60;return`${n}h ${o}m ${s}s`}async function N(){var e;try{const t=y();let n=null;const o=(e=i==null?void 0:i.initDataUnsafe)==null?void 0:e.start_param;o!=null&&o.startsWith("ref")&&(n=o.replace("ref",""));const s=await l("/auth",{method:"POST",body:JSON.stringify({telegramId:t.telegramId,username:t.username,firstName:t.firstName,referrerId:n})});a.user=s.user,a.isAdmin=s.isAdmin,a.settings=s.settings,await f(),m()}catch(t){document.getElementById("app").innerHTML=`<div class="error">${t.message}</div>`}}async function f(){try{const e=await l("/channels");a.channels=e.channels,a.allSubscribed=e.allSubscribed}catch{}}async function B(){const e=await l("/referrals");a.referrals=e.referrals,a.refStats=e.stats,a.refLink=e.link}async function b(){const e=await l("/tasks");a.tasks=e.tasks}async function S(){const e=await l("/promo/my");a.myPromos=e.promos}async function P(){const e=await l("/user");a.user=e.user,a.settings=e.settings}function m(){const e=document.getElementById("app");if(!a.allSubscribed&&a.channels.length>0){e.innerHTML=C();return}e.innerHTML=`
    <div class="bg-grid"></div>
    <div class="glow glow-1"></div>
    <div class="glow glow-2"></div>
    <header class="header">
      <div class="logo">
        <span class="logo-icon">⛏️</span>
        <div>
          <div class="logo-title">MINEX</div>
          <div class="logo-sub">Earn MN · Withdraw Gram</div>
        </div>
      </div>
      ${a.isAdmin?'<button class="admin-btn" onclick="window.showAdmin()">👑</button>':""}
    </header>
    <main class="main">${E()}</main>
    <nav class="nav">
      ${w("mine","⛏️","Mine")}
      ${w("tasks","📋","Tasks")}
      ${w("wallet","💳","Wallet")}
      ${w("referrals","👥","Referrals")}
      ${w("promo","🎁","Promo")}
    </nav>
  `}function w(e,t,n){return`<button class="nav-btn ${a.tab===e?"active":""}" onclick="window.setTab('${e}')">
    <span class="nav-icon">${t}</span>
    <small>${n}</small>
  </button>`}function C(){return`
    <div class="gate">
      <div class="gate-icon">📢</div>
      <h2>Subscribe Required</h2>
      <p>Join these channels to access Minex</p>
      <div class="gate-list">
        ${a.channels.map(e=>`
          <a href="${e.url}" target="_blank" class="gate-channel ${e.subscribed?"done":""}">
            ${e.subscribed?"✅":"📢"} ${e.title}
          </a>
        `).join("")}
      </div>
      <button class="btn-primary" onclick="window.checkSubs()">Check Subscription</button>
    </div>
  `}function E(){switch(a.tab){case"mine":return h();case"tasks":return A();case"wallet":return O();case"referrals":return D();case"promo":return U();default:return h()}}function h(){const e=a.user,t=e.lastMineAt?e.lastMineAt+86400:0,n=Math.floor(Date.now()/1e3);e.mnBalance>0&&(!e.lastMineAt||n>=t);const o=e.mnBalance>0&&e.lastMineAt&&n<t,s=e.mnBalance<=0,r=a.settings.dailyMinePerMn||1e3,u=a.settings.dailyMineRate;let p="";s?p=`<button class="btn-claim btn-tasks" onclick="window.goToTasks()">
      📋 Complete Tasks to Earn MN
    </button>
    <p class="mine-hint">Earn MN from tasks, referrals & promo codes — then claim daily Gram rewards</p>`:o?p=`<button class="btn-claim disabled" disabled>
      ⏳ Next claim in ${M(t)}
    </button>
    <p class="mine-hint">Come back every 24h to collect your daily reward</p>`:p=`<button class="btn-claim" onclick="window.claimMine()">
      ⛏️ Claim Daily Reward
    </button>
    <p class="mine-hint">Tap to collect — resets every 24 hours</p>`;const g=Array.from({length:12},(_,$)=>`<span class="particle" style="--i:${$}"></span>`).join("");return`
    <div class="balance-card glass shine">
      <div class="balance-row">
        <div class="balance-item">
          <span class="label">MN Balance</span>
          <span class="value cyan">${c(e.mnBalance,2)}</span>
        </div>
        <div class="divider"></div>
        <div class="balance-item">
          <span class="label">Gram Balance</span>
          <span class="value purple">${c(e.gramBalance,4)}</span>
        </div>
      </div>
    </div>
    <div class="mine-card glass shine ${s?"mine-empty":"mining-active"}">
      <div class="mine-orbit ${s?"paused":o?"cooldown":"active"}">
        <div class="orbit-ring r1"></div>
        <div class="orbit-ring r2"></div>
        <div class="orbit-core">
          <div class="core-glow"></div>
          <div class="mine-rate">${s?"—":c(e.dailyReward,4)}</div>
          <div class="mine-label">${s?"No MN yet":"Gram / 24h"}</div>
        </div>
        ${s?"":`<div class="particles">${g}</div>`}
      </div>
      <p class="mine-info">${u} Gram every 24h per <b>${r} MN</b></p>
      ${p}
    </div>
  `}function I(e){const t={channel:{icon:"📢",label:"Channel"},group:{icon:"👥",label:"Group"},bot:{icon:"🤖",label:"Bot"},youtube:{icon:"▶️",label:"YouTube"},twitter:{icon:"𝕏",label:"Twitter"},link:{icon:"🔗",label:"Link"}};return t[e]||t.link}function A(){return a.tasks.length?a.tasks.map(e=>{const t=I(e.type),n=Number(e.completed)===1,o=e.verify||["channel","group"].includes(e.type);return`
      <div class="task-card glass shine ${n?"done":""}">
        <div class="task-head">
          <div>
            <span class="task-type">${t.icon} ${t.label}</span>
            <h3>${e.title}</h3>
          </div>
          <span class="reward">+${e.reward_mn} MN</span>
        </div>
        ${e.description?`<p>${e.description}</p>`:""}
        <div class="task-actions">
          ${e.url&&!n?`<a href="${e.url}" target="_blank" class="btn-open" onclick="window.openTaskLink(event, '${e.url}')">Open</a>`:""}
          ${n?'<button class="btn-sm done" disabled>✅ Done</button>':`<button class="btn-sm verify" onclick="window.completeTask(${e.id})">${o?"Verify":"Claim"}</button>`}
        </div>
      </div>
    `}).join(""):'<div class="empty glass">No tasks yet — check back soon</div>'}function O(){const e=a.user;return`
    <div class="wallet-tabs">
      ${["deposit","withdraw","connect"].map(n=>`<button class="wtab ${a.walletSub===n?"active":""}" onclick="window.setWalletSub('${n}')">${n}</button>`).join("")}
    </div>
    ${a.walletSub==="deposit"?x(e):""}
    ${a.walletSub==="withdraw"?L(e):""}
    ${a.walletSub==="connect"?R(e):""}
  `}function x(e){const t=a.settings.depositAddress||"";return`
    <div class="wallet-card glass">
      <h3>📥 Deposit TON</h3>
      <p class="hint">Send TON with your unique memo. Auto-credited in seconds.</p>
      <div class="field">
        <label>Address</label>
        <div class="copy-field" onclick="copyText('${t}')">
          <code>${t}</code><span>📋</span>
        </div>
      </div>
      <div class="field">
        <label>Your Memo (required)</label>
        <div class="copy-field highlight" onclick="copyText('${e.depositMemo}')">
          <code>${e.depositMemo}</code><span>📋</span>
        </div>
      </div>
      <p class="rate">Rate: 1 TON = ${a.settings.depositRateMn} MN</p>
    </div>
  `}function L(e){return`
    <div class="wallet-card glass">
      <h3>💰 Withdraw Gram</h3>
      <p class="hint">Auto-sent to your connected wallet. Memo: @Minexnbot</p>
      <div class="balance-sm">Available: <b>${c(e.gramBalance,4)} Gram</b></div>
      <input type="number" id="withdrawAmt" class="input" placeholder="Amount in Gram" step="0.001" min="${a.settings.minWithdrawGram}" />
      <button class="btn-primary" onclick="window.doWithdraw()">Withdraw</button>
      <p class="rate">Min: ${a.settings.minWithdrawGram} Gram</p>
    </div>
  `}function R(e){return`
    <div class="wallet-card glass">
      <h3>🔗 Connect Wallet</h3>
      <p class="hint">TON Keeper or any TON wallet address</p>
      ${e.walletAddress?`<div class="connected">✅ ${e.walletAddress}</div>`:""}
      <input type="text" id="walletAddr" class="input" placeholder="UQ... wallet address" value="${e.walletAddress||""}" />
      <button class="btn-primary" onclick="window.connectWallet()">Save Wallet</button>
    </div>
  `}function D(){return`
    <div class="wallet-card glass">
      <h3>👥 Referral Program</h3>
      <div class="ref-stats">
        <div><span>${a.refStats.count||0}</span><small>Referrals</small></div>
        <div><span>${c(a.refStats.earnedMn||0,0)}</span><small>MN earned</small></div>
        <div><span>${c(a.refStats.earnedGram||0,4)}</span><small>Gram earned</small></div>
      </div>
      <p class="hint">Earn <b>${a.settings.referralBonus} MN</b> per signup + <b>${a.settings.referralPercent}%</b> of their daily mining</p>
      <div class="copy-field" onclick="copyText('${a.refLink}')">
        <code>${a.refLink||"Loading..."}</code><span>📋</span>
      </div>
      <button class="btn-sm" onclick="window.shareRef()">Share Link</button>
    </div>
    ${a.referrals.length?a.referrals.map(e=>`
      <div class="ref-item glass">${e.firstName||e.username||e.telegramId} — ${c(e.mnBalance,0)} MN</div>
    `).join(""):'<div class="empty">No referrals yet — share your link!</div>'}
  `}function U(){var t;const e=((t=a.user)==null?void 0:t.mnBalance)||0;return`
    <div class="wallet-card glass shine">
      <h3>🎁 Use Promo Code</h3>
      <input type="text" id="promoCode" class="input" placeholder="Enter code" />
      <button class="btn-primary" onclick="window.usePromo()">Claim Reward</button>
    </div>
    <div class="wallet-card glass shine">
      <h3>🎫 Create Your Promo</h3>
      <p class="hint">Your balance: <b class="cyan">${c(e,2)} MN</b> — cost = MN × people</p>
      <input type="text" id="newPromoCode" class="input" placeholder="Code name (e.g. FRIENDS)" />
      <input type="number" id="newPromoAmt" class="input" placeholder="MN per person" min="1" step="1" oninput="window.updatePromoCost()" />
      <input type="number" id="newPromoUses" class="input" placeholder="Number of people" min="1" step="1" oninput="window.updatePromoCost()" />
      <p class="promo-cost" id="promoCostPreview">Total cost: —</p>
      <button class="btn-primary" onclick="window.createPromo()">Create Promo</button>
    </div>
    ${a.myPromos.length?`
      <h4 class="section-title">Your Promos</h4>
      ${a.myPromos.map(n=>`
        <div class="promo-item glass">
          <b>${n.code}</b> — ${n.reward_mn} MN × ${n.used_count}/${n.max_uses}
        </div>
      `).join("")}
    `:""}
  `}window.setTab=async e=>{a.tab=e,e==="referrals"&&await B(),e==="tasks"&&await b(),e==="promo"&&await S(),m()};window.setWalletSub=e=>{a.walletSub=e,m()};window.claimMine=async()=>{var e;if(a.user.mnBalance<=0){window.goToTasks();return}try{const t=await l("/mine",{method:"POST",body:"{}"});a.user=t.user,d(`+${c(t.reward,4)} Gram claimed!`),m()}catch(t){(e=t.message)!=null&&e.toLowerCase().includes("task")?window.goToTasks():d(t.message)}};window.goToTasks=async()=>{a.tab="tasks",await b(),m(),d("Complete tasks to earn MN!")};window.doWithdraw=async()=>{const e=document.getElementById("withdrawAmt").value;try{const t=await l("/withdraw",{method:"POST",body:JSON.stringify({amount:Number(e)})});a.user=t.user,d("Withdrawal sent!"),m()}catch(t){d(t.message)}};window.connectWallet=async()=>{const e=document.getElementById("walletAddr").value.trim();try{const t=await l("/wallet/connect",{method:"POST",body:JSON.stringify({address:e})});a.user=t.user,d("Wallet connected!"),m()}catch(t){d(t.message)}};window.usePromo=async()=>{const e=document.getElementById("promoCode").value.trim();try{const t=await l("/promo/use",{method:"POST",body:JSON.stringify({code:e})});a.user=t.user,d(`Claimed! +${t.rewardMn} MN`),m()}catch(t){d(t.message)}};window.createPromo=async()=>{var s;const e=document.getElementById("newPromoCode").value.trim(),t=Number(document.getElementById("newPromoAmt").value),n=Number(document.getElementById("newPromoUses").value);if(!e||!t||!n){d("Fill code, MN amount, and people count");return}const o=t*n;if(o>(((s=a.user)==null?void 0:s.mnBalance)||0)){d(`Need ${o} MN (you have ${c(a.user.mnBalance,2)})`);return}try{const r=await l("/promo/create",{method:"POST",body:JSON.stringify({code:e,rewardMn:t,maxUses:n})});a.user=r.user,a.myPromos=r.promos,d(`Promo created! Locked ${r.totalCost} MN`),m()}catch(r){d(r.message)}};window.updatePromoCost=()=>{var r,u,p;const e=Number((r=document.getElementById("newPromoAmt"))==null?void 0:r.value)||0,t=Number((u=document.getElementById("newPromoUses"))==null?void 0:u.value)||0,n=document.getElementById("promoCostPreview");if(!n)return;const o=e*t,s=o>0&&o<=(((p=a.user)==null?void 0:p.mnBalance)||0);n.textContent=o>0?`Total cost: ${o} MN`:"Total cost: —",n.style.color=s||o===0?"":"#ff6b8a"};window.openTaskLink=(e,t)=>{e.preventDefault(),i!=null&&i.openLink?i.openLink(t):i!=null&&i.openTelegramLink&&t.includes("t.me")?i.openTelegramLink(t):window.open(t,"_blank")};window.completeTask=async e=>{try{const t=await l("/tasks/complete",{method:"POST",body:JSON.stringify({taskId:e})});a.user=t.user,d(`Verified! +${t.rewardMn} MN`),await b(),m()}catch(t){d(t.message)}};window.checkSubs=async()=>{await f(),m()};window.shareRef=()=>{const e=a.refLink;i!=null&&i.openTelegramLink?i.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(e)}&text=Join Minex and earn MN!`):T(e)};window.showAdmin=async()=>{a.adminTab="stats",await window.setAdminTab("stats")};window.closeAdmin=()=>m();function G(){return`
    <div class="admin-panel">
      <div class="admin-head">
        <button onclick="window.closeAdmin()">← Back</button>
        <h2>👑 Admin</h2>
      </div>
      <div class="admin-tabs">
        ${["stats","channels","promos","tasks","settings"].map(e=>`<button class="${a.adminTab===e?"active":""}" onclick="window.setAdminTab('${e}')">${e}</button>`).join("")}
      </div>
      <div class="admin-body">${W()}</div>
    </div>
  `}window.setAdminTab=async e=>{if(a.adminTab=e,e==="stats"){const t=await l("/admin/stats");a.adminData.stats=t}if(e==="channels"){const t=await l("/admin/channels");a.adminData.channels=t.channels}if(e==="promos"){const t=await l("/admin/promos");a.adminData.promos=t.promos}if(e==="tasks"){const t=await l("/admin/tasks");a.adminData.tasks=t.tasks}document.getElementById("app").innerHTML=G()};function W(){const e=a.adminData;switch(a.adminTab){case"stats":if(!e.stats)return'<div class="empty">Loading...</div>';const t=e.stats.stats;return`
        <div class="glass admin-stat">
          <p>Users: <b>${t.users}</b></p>
          <p>Total MN: <b>${c(t.totalMn,0)}</b></p>
          <p>Total Gram: <b>${c(t.totalGram,4)}</b></p>
          <p>Deposits TON: <b>${c(t.deposits,4)}</b></p>
          <p>Hot Wallet: <b>${c(e.stats.hotBalance,4)} TON</b></p>
        </div>
        <textarea id="broadcastText" class="input" placeholder="Broadcast message"></textarea>
        <button class="btn-primary" onclick="window.doBroadcast()">Send Broadcast</button>
      `;case"channels":return`
        <input id="chTitle" class="input" placeholder="Channel title" />
        <input id="chUsername" class="input" placeholder="@username" />
        <input id="chUrl" class="input" placeholder="https://t.me/..." />
        <button class="btn-primary" onclick="window.addChannel()">Add Channel</button>
        ${(e.channels||[]).map(n=>`
          <div class="glass">${n.title} — ${n.username}
            <button onclick="window.delChannel(${n.id})">🗑</button>
          </div>
        `).join("")}
      `;case"promos":return`
        <input id="apCode" class="input" placeholder="Code" />
        <input id="apMn" class="input" placeholder="MN reward" type="number" />
        <input id="apGram" class="input" placeholder="Gram reward" type="number" />
        <input id="apUses" class="input" placeholder="Max uses" type="number" />
        <button class="btn-primary" onclick="window.addAdminPromo()">Create</button>
        ${(e.promos||[]).map(n=>`
          <div class="glass">${n.code} — ${n.reward_mn}MN ${n.reward_gram}G (${n.used_count}/${n.max_uses})
            <button onclick="window.delPromo(${n.id})">🗑</button>
          </div>
        `).join("")}
      `;case"tasks":return`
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
        ${(e.tasks||[]).map(n=>`
          <div class="glass task-admin-row">
            <div><b>${n.title}</b> · ${n.type} · +${n.reward_mn} MN</div>
            <button onclick="window.delTask(${n.id})">🗑</button>
          </div>
        `).join("")}
      `;case"settings":return`
        <input id="sDepositRate" class="input" placeholder="MN per TON" value="${a.settings.depositRateMn}" />
        <input id="sMineRate" class="input" placeholder="Gram per 1000 MN / 24h" value="${a.settings.dailyMineRate}" />
        <input id="sRefBonus" class="input" placeholder="Referral bonus MN" value="${a.settings.referralBonus}" />
        <input id="sRefPct" class="input" placeholder="Referral %" value="${a.settings.referralPercent}" />
        <button class="btn-primary" onclick="window.saveSettings()">Save Settings</button>
      `;default:return""}}window.doBroadcast=async()=>{const e=document.getElementById("broadcastText").value;await l("/admin/broadcast",{method:"POST",body:JSON.stringify({text:e})}),d("Broadcast sent!")};window.addChannel=async()=>{await l("/admin/channels",{method:"POST",body:JSON.stringify({title:document.getElementById("chTitle").value,username:document.getElementById("chUsername").value,url:document.getElementById("chUrl").value})}),await window.setAdminTab("channels")};window.delChannel=async e=>{await l(`/admin/channels/${e}`,{method:"DELETE"}),await window.setAdminTab("channels")};window.addAdminPromo=async()=>{await l("/admin/promos",{method:"POST",body:JSON.stringify({code:document.getElementById("apCode").value,rewardMn:document.getElementById("apMn").value,rewardGram:document.getElementById("apGram").value,maxUses:document.getElementById("apUses").value})}),await window.setAdminTab("promos")};window.delPromo=async e=>{await l(`/admin/promos/${e}`,{method:"DELETE"}),await window.setAdminTab("promos")};window.addAdminTask=async()=>{await l("/admin/tasks",{method:"POST",body:JSON.stringify({title:document.getElementById("tTitle").value,description:document.getElementById("tDesc").value,type:document.getElementById("tType").value,url:document.getElementById("tUrl").value,chatId:document.getElementById("tChatId").value,rewardMn:document.getElementById("tMn").value,verify:["channel","group"].includes(document.getElementById("tType").value)})}),await window.setAdminTab("tasks"),d("Task added!")};window.onTaskTypeChange=()=>{var o;const e=(o=document.getElementById("tType"))==null?void 0:o.value,t=document.getElementById("tVerifyHint"),n=document.getElementById("tChatId");t&&(e==="channel"||e==="group"?(t.textContent="Bot must be admin — users Verify after joining",n&&(n.placeholder="@channel or @group (required for verify)")):e==="bot"?t.textContent="User opens bot link then claims reward":t.textContent="External link — user opens then claims")};window.delTask=async e=>{await l(`/admin/tasks/${e}`,{method:"DELETE"}),await window.setAdminTab("tasks")};window.saveSettings=async()=>{await l("/admin/settings",{method:"POST",body:JSON.stringify({depositRateMn:document.getElementById("sDepositRate").value,dailyMineRate:document.getElementById("sMineRate").value,referralBonus:document.getElementById("sRefBonus").value,referralPercent:document.getElementById("sRefPct").value})}),await P(),d("Settings saved!")};N();
