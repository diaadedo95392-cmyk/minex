(function(){const a=document.createElement("link").relList;if(a&&a.supports&&a.supports("modulepreload"))return;for(const n of document.querySelectorAll('link[rel="modulepreload"]'))d(n);new MutationObserver(n=>{for(const l of n)if(l.type==="childList")for(const p of l.addedNodes)p.tagName==="LINK"&&p.rel==="modulepreload"&&d(p)}).observe(document,{childList:!0,subtree:!0});function s(n){const l={};return n.integrity&&(l.integrity=n.integrity),n.referrerPolicy&&(l.referrerPolicy=n.referrerPolicy),n.crossOrigin==="use-credentials"?l.credentials="include":n.crossOrigin==="anonymous"?l.credentials="omit":l.credentials="same-origin",l}function d(n){if(n.ep)return;n.ep=!0;const l=s(n);fetch(n.href,l)}})();var b;const r=(b=window.Telegram)==null?void 0:b.WebApp;r&&(r.ready(),r.expand(),r.setHeaderColor("#0a0a12"),r.setBackgroundColor("#0a0a12"));const t={user:null,isAdmin:!1,settings:{},tab:"mine",walletSub:"deposit",adminTab:"stats",referrals:[],refStats:{},refLink:"",tasks:[],channels:[],allSubscribed:!0,myPromos:[],adminData:{}};function y(){var e,a;return(a=(e=r==null?void 0:r.initDataUnsafe)==null?void 0:e.user)!=null&&a.id?String(r.initDataUnsafe.user.id):"7540135158"}function h(){var a;const e=(a=r==null?void 0:r.initDataUnsafe)==null?void 0:a.user;return{telegramId:y(),username:(e==null?void 0:e.username)||"",firstName:(e==null?void 0:e.first_name)||"User",initData:(r==null?void 0:r.initData)||""}}async function i(e,a={}){const s=h(),d={"Content-Type":"application/json","x-telegram-id":s.telegramId,"x-telegram-init-data":s.initData},n=await fetch(`/api${e}`,{...a,headers:{...d,...a.headers}}),l=await n.json();if(!n.ok)throw new Error(l.error||"Request failed");return l}function c(e,a=4){return Number(e||0).toFixed(a).replace(/\.?0+$/,s=>s==="."?"":s.replace(/0+$/,"").replace(/\.$/,""))}function g(e){navigator.clipboard.writeText(e).then(()=>o("Copied!"))}function o(e){const a=document.createElement("div");a.className="toast",a.textContent=e,document.body.appendChild(a),setTimeout(()=>a.remove(),2500)}function $(e){const a=e-Math.floor(Date.now()/1e3);if(a<=0)return"Ready";const s=Math.floor(a/3600),d=Math.floor(a%3600/60),n=a%60;return`${s}h ${d}m ${n}s`}async function k(){var e;try{const a=h();let s=null;const d=(e=r==null?void 0:r.initDataUnsafe)==null?void 0:e.start_param;d!=null&&d.startsWith("ref")&&(s=d.replace("ref",""));const n=await i("/auth",{method:"POST",body:JSON.stringify({telegramId:a.telegramId,username:a.username,firstName:a.firstName,referrerId:s})});t.user=n.user,t.isAdmin=n.isAdmin,t.settings=n.settings,await f(),m()}catch(a){document.getElementById("app").innerHTML=`<div class="error">${a.message}</div>`}}async function f(){try{const e=await i("/channels");t.channels=e.channels,t.allSubscribed=e.allSubscribed}catch{}}async function T(){const e=await i("/referrals");t.referrals=e.referrals,t.refStats=e.stats,t.refLink=e.link}async function v(){const e=await i("/tasks");t.tasks=e.tasks}async function M(){const e=await i("/promo/my");t.myPromos=e.promos}async function N(){const e=await i("/user");t.user=e.user,t.settings=e.settings}function m(){const e=document.getElementById("app");if(!t.allSubscribed&&t.channels.length>0){e.innerHTML=S();return}e.innerHTML=`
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
      ${t.isAdmin?'<button class="admin-btn" onclick="window.showAdmin()">👑</button>':""}
    </header>
    <main class="main">${P()}</main>
    <nav class="nav">
      ${u("mine","⛏️","Mine")}
      ${u("tasks","📋","Tasks")}
      ${u("wallet","💳","Wallet")}
      ${u("referrals","👥","Referrals")}
      ${u("promo","🎁","Promo")}
    </nav>
  `}function u(e,a,s){return`<button class="nav-btn ${t.tab===e?"active":""}" onclick="window.setTab('${e}')">
    <span>${a}</span><small>${s}</small>
  </button>`}function S(){return`
    <div class="gate">
      <div class="gate-icon">📢</div>
      <h2>Subscribe Required</h2>
      <p>Join these channels to access Minex</p>
      <div class="gate-list">
        ${t.channels.map(e=>`
          <a href="${e.url}" target="_blank" class="gate-channel ${e.subscribed?"done":""}">
            ${e.subscribed?"✅":"📢"} ${e.title}
          </a>
        `).join("")}
      </div>
      <button class="btn-primary" onclick="window.checkSubs()">Check Subscription</button>
    </div>
  `}function P(){switch(t.tab){case"mine":return w();case"tasks":return A();case"wallet":return B();case"referrals":return C();case"promo":return R();default:return w()}}function w(){const e=t.user,a=e.lastMineAt?e.lastMineAt+86400:0,s=!e.lastMineAt||Math.floor(Date.now()/1e3)>=a;return`
    <div class="balance-card glass">
      <div class="balance-row">
        <div class="balance-item">
          <span class="label">MN Balance</span>
          <span class="value cyan">${c(e.mnBalance,2)}</span>
        </div>
        <div class="balance-item">
          <span class="label">Gram Balance</span>
          <span class="value purple">${c(e.gramBalance,4)}</span>
        </div>
      </div>
    </div>
    <div class="mine-card glass">
      <div class="mine-ring">
        <div class="mine-inner">
          <div class="mine-rate">${c(e.dailyReward,4)}</div>
          <div class="mine-label">Gram / day</div>
        </div>
      </div>
      <p class="mine-info">Daily reward: <b>${t.settings.dailyMineRate} Gram</b> per 100 MN</p>
      <button class="btn-claim ${s?"":"disabled"}" onclick="window.claimMine()" ${s?"":"disabled"}>
        ${s?"⛏️ Claim Daily Reward":`⏳ ${$(a)}`}
      </button>
    </div>
    <div class="info-cards">
      <div class="info-card glass">
        <span>📥 Deposit</span>
        <small>Auto credit with memo</small>
      </div>
      <div class="info-card glass">
        <span>👥 Referral</span>
        <small>${t.settings.referralBonus} MN + ${t.settings.referralPercent}%</small>
      </div>
    </div>
  `}function A(){return t.tasks.length?t.tasks.map(e=>`
    <div class="task-card glass">
      <div class="task-head">
        <h3>${e.title}</h3>
        <span class="reward">+${e.reward_mn} MN ${e.reward_gram?`+ ${e.reward_gram} G`:""}</span>
      </div>
      <p>${e.description||""}</p>
      ${e.url?`<a href="${e.url}" target="_blank" class="task-link">Open →</a>`:""}
      <button class="btn-sm" onclick="window.completeTask(${e.id})">Complete</button>
    </div>
  `).join(""):'<div class="empty">No tasks yet</div>'}function B(){const e=t.user;return`
    <div class="wallet-tabs">
      ${["deposit","withdraw","connect"].map(s=>`<button class="wtab ${t.walletSub===s?"active":""}" onclick="window.setWalletSub('${s}')">${s}</button>`).join("")}
    </div>
    ${t.walletSub==="deposit"?E(e):""}
    ${t.walletSub==="withdraw"?O(e):""}
    ${t.walletSub==="connect"?I(e):""}
  `}function E(e){const a=t.settings.depositAddress||"";return`
    <div class="wallet-card glass">
      <h3>📥 Deposit TON</h3>
      <p class="hint">Send TON with your unique memo. Auto-credited in seconds.</p>
      <div class="field">
        <label>Address</label>
        <div class="copy-field" onclick="copyText('${a}')">
          <code>${a}</code><span>📋</span>
        </div>
      </div>
      <div class="field">
        <label>Your Memo (required)</label>
        <div class="copy-field highlight" onclick="copyText('${e.depositMemo}')">
          <code>${e.depositMemo}</code><span>📋</span>
        </div>
      </div>
      <p class="rate">Rate: 1 TON = ${t.settings.depositRateMn} MN</p>
    </div>
  `}function O(e){return`
    <div class="wallet-card glass">
      <h3>💰 Withdraw Gram</h3>
      <p class="hint">Auto-sent to your connected wallet. Memo: @Minexnbot</p>
      <div class="balance-sm">Available: <b>${c(e.gramBalance,4)} Gram</b></div>
      <input type="number" id="withdrawAmt" class="input" placeholder="Amount in Gram" step="0.001" min="${t.settings.minWithdrawGram}" />
      <button class="btn-primary" onclick="window.doWithdraw()">Withdraw</button>
      <p class="rate">Min: ${t.settings.minWithdrawGram} Gram</p>
    </div>
  `}function I(e){return`
    <div class="wallet-card glass">
      <h3>🔗 Connect Wallet</h3>
      <p class="hint">TON Keeper or any TON wallet address</p>
      ${e.walletAddress?`<div class="connected">✅ ${e.walletAddress}</div>`:""}
      <input type="text" id="walletAddr" class="input" placeholder="UQ... wallet address" value="${e.walletAddress||""}" />
      <button class="btn-primary" onclick="window.connectWallet()">Save Wallet</button>
    </div>
  `}function C(){return`
    <div class="wallet-card glass">
      <h3>👥 Referral Program</h3>
      <div class="ref-stats">
        <div><span>${t.refStats.count||0}</span><small>Referrals</small></div>
        <div><span>${c(t.refStats.earnedMn||0,0)}</span><small>MN earned</small></div>
        <div><span>${c(t.refStats.earnedGram||0,4)}</span><small>Gram earned</small></div>
      </div>
      <p class="hint">Earn <b>${t.settings.referralBonus} MN</b> per signup + <b>${t.settings.referralPercent}%</b> of their daily mining</p>
      <div class="copy-field" onclick="copyText('${t.refLink}')">
        <code>${t.refLink||"Loading..."}</code><span>📋</span>
      </div>
      <button class="btn-sm" onclick="window.shareRef()">Share Link</button>
    </div>
    ${t.referrals.length?t.referrals.map(e=>`
      <div class="ref-item glass">${e.firstName||e.username||e.telegramId} — ${c(e.mnBalance,0)} MN</div>
    `).join(""):'<div class="empty">No referrals yet — share your link!</div>'}
  `}function R(){return`
    <div class="wallet-card glass">
      <h3>🎁 Use Promo Code</h3>
      <input type="text" id="promoCode" class="input" placeholder="Enter code" />
      <button class="btn-primary" onclick="window.usePromo()">Claim</button>
    </div>
    <div class="wallet-card glass">
      <h3>🎫 Create Your Promo</h3>
      <p class="hint">Distribute MN from your balance to friends</p>
      <input type="text" id="newPromoCode" class="input" placeholder="Code name" />
      <input type="number" id="newPromoAmt" class="input" placeholder="MN per person" />
      <input type="number" id="newPromoUses" class="input" placeholder="Number of people" />
      <button class="btn-primary" onclick="window.createPromo()">Create Promo</button>
    </div>
    ${t.myPromos.length?`
      <h4 class="section-title">Your Promos</h4>
      ${t.myPromos.map(e=>`
        <div class="promo-item glass">
          <b>${e.code}</b> — ${e.reward_mn} MN × ${e.used_count}/${e.max_uses}
        </div>
      `).join("")}
    `:""}
  `}window.setTab=async e=>{t.tab=e,e==="referrals"&&await T(),e==="tasks"&&await v(),e==="promo"&&await M(),m()};window.setWalletSub=e=>{t.walletSub=e,m()};window.claimMine=async()=>{try{const e=await i("/mine",{method:"POST",body:"{}"});t.user=e.user,o(`+${c(e.reward,4)} Gram claimed!`),m()}catch(e){o(e.message)}};window.doWithdraw=async()=>{const e=document.getElementById("withdrawAmt").value;try{const a=await i("/withdraw",{method:"POST",body:JSON.stringify({amount:Number(e)})});t.user=a.user,o("Withdrawal sent!"),m()}catch(a){o(a.message)}};window.connectWallet=async()=>{const e=document.getElementById("walletAddr").value.trim();try{const a=await i("/wallet/connect",{method:"POST",body:JSON.stringify({address:e})});t.user=a.user,o("Wallet connected!"),m()}catch(a){o(a.message)}};window.usePromo=async()=>{const e=document.getElementById("promoCode").value.trim();try{const a=await i("/promo/use",{method:"POST",body:JSON.stringify({code:e})});t.user=a.user,o(`Claimed! +${a.rewardMn} MN`),m()}catch(a){o(a.message)}};window.createPromo=async()=>{const e=document.getElementById("newPromoCode").value.trim(),a=document.getElementById("newPromoAmt").value,s=document.getElementById("newPromoUses").value;try{const d=await i("/promo/create",{method:"POST",body:JSON.stringify({code:e,rewardMn:Number(a),maxUses:Number(s)})});t.user=d.user,t.myPromos=d.promos,o("Promo created!"),m()}catch(d){o(d.message)}};window.completeTask=async e=>{try{const a=await i("/tasks/complete",{method:"POST",body:JSON.stringify({taskId:e})});t.user=a.user,o("Task completed!"),await v(),m()}catch(a){o(a.message)}};window.checkSubs=async()=>{await f(),m()};window.shareRef=()=>{const e=t.refLink;r!=null&&r.openTelegramLink?r.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(e)}&text=Join Minex and earn MN!`):g(e)};window.showAdmin=async()=>{t.adminTab="stats",await window.setAdminTab("stats")};window.closeAdmin=()=>m();function D(){return`
    <div class="admin-panel">
      <div class="admin-head">
        <button onclick="window.closeAdmin()">← Back</button>
        <h2>👑 Admin</h2>
      </div>
      <div class="admin-tabs">
        ${["stats","channels","promos","tasks","settings"].map(e=>`<button class="${t.adminTab===e?"active":""}" onclick="window.setAdminTab('${e}')">${e}</button>`).join("")}
      </div>
      <div class="admin-body">${x()}</div>
    </div>
  `}window.setAdminTab=async e=>{if(t.adminTab=e,e==="stats"){const a=await i("/admin/stats");t.adminData.stats=a}if(e==="channels"){const a=await i("/admin/channels");t.adminData.channels=a.channels}if(e==="promos"){const a=await i("/admin/promos");t.adminData.promos=a.promos}if(e==="tasks"){const a=await i("/admin/tasks");t.adminData.tasks=a.tasks}document.getElementById("app").innerHTML=D()};function x(){const e=t.adminData;switch(t.adminTab){case"stats":if(!e.stats)return'<div class="empty">Loading...</div>';const a=e.stats.stats;return`
        <div class="glass admin-stat">
          <p>Users: <b>${a.users}</b></p>
          <p>Total MN: <b>${c(a.totalMn,0)}</b></p>
          <p>Total Gram: <b>${c(a.totalGram,4)}</b></p>
          <p>Deposits TON: <b>${c(a.deposits,4)}</b></p>
          <p>Hot Wallet: <b>${c(e.stats.hotBalance,4)} TON</b></p>
        </div>
        <textarea id="broadcastText" class="input" placeholder="Broadcast message"></textarea>
        <button class="btn-primary" onclick="window.doBroadcast()">Send Broadcast</button>
      `;case"channels":return`
        <input id="chTitle" class="input" placeholder="Channel title" />
        <input id="chUsername" class="input" placeholder="@username" />
        <input id="chUrl" class="input" placeholder="https://t.me/..." />
        <button class="btn-primary" onclick="window.addChannel()">Add Channel</button>
        ${(e.channels||[]).map(s=>`
          <div class="glass">${s.title} — ${s.username}
            <button onclick="window.delChannel(${s.id})">🗑</button>
          </div>
        `).join("")}
      `;case"promos":return`
        <input id="apCode" class="input" placeholder="Code" />
        <input id="apMn" class="input" placeholder="MN reward" type="number" />
        <input id="apGram" class="input" placeholder="Gram reward" type="number" />
        <input id="apUses" class="input" placeholder="Max uses" type="number" />
        <button class="btn-primary" onclick="window.addAdminPromo()">Create</button>
        ${(e.promos||[]).map(s=>`
          <div class="glass">${s.code} — ${s.reward_mn}MN ${s.reward_gram}G (${s.used_count}/${s.max_uses})
            <button onclick="window.delPromo(${s.id})">🗑</button>
          </div>
        `).join("")}
      `;case"tasks":return`
        <input id="tTitle" class="input" placeholder="Title" />
        <input id="tDesc" class="input" placeholder="Description" />
        <input id="tMn" class="input" placeholder="MN reward" type="number" />
        <input id="tUrl" class="input" placeholder="URL" />
        <button class="btn-primary" onclick="window.addAdminTask()">Add Task</button>
        ${(e.tasks||[]).map(s=>`
          <div class="glass">${s.title} — ${s.reward_mn} MN
            <button onclick="window.delTask(${s.id})">🗑</button>
          </div>
        `).join("")}
      `;case"settings":return`
        <input id="sDepositRate" class="input" placeholder="MN per TON" value="${t.settings.depositRateMn}" />
        <input id="sMineRate" class="input" placeholder="Gram per 100 MN/day" value="${t.settings.dailyMineRate}" />
        <input id="sRefBonus" class="input" placeholder="Referral bonus MN" value="${t.settings.referralBonus}" />
        <input id="sRefPct" class="input" placeholder="Referral %" value="${t.settings.referralPercent}" />
        <button class="btn-primary" onclick="window.saveSettings()">Save Settings</button>
      `;default:return""}}window.doBroadcast=async()=>{const e=document.getElementById("broadcastText").value;await i("/admin/broadcast",{method:"POST",body:JSON.stringify({text:e})}),o("Broadcast sent!")};window.addChannel=async()=>{await i("/admin/channels",{method:"POST",body:JSON.stringify({title:document.getElementById("chTitle").value,username:document.getElementById("chUsername").value,url:document.getElementById("chUrl").value})}),await window.setAdminTab("channels")};window.delChannel=async e=>{await i(`/admin/channels/${e}`,{method:"DELETE"}),await window.setAdminTab("channels")};window.addAdminPromo=async()=>{await i("/admin/promos",{method:"POST",body:JSON.stringify({code:document.getElementById("apCode").value,rewardMn:document.getElementById("apMn").value,rewardGram:document.getElementById("apGram").value,maxUses:document.getElementById("apUses").value})}),await window.setAdminTab("promos")};window.delPromo=async e=>{await i(`/admin/promos/${e}`,{method:"DELETE"}),await window.setAdminTab("promos")};window.addAdminTask=async()=>{await i("/admin/tasks",{method:"POST",body:JSON.stringify({title:document.getElementById("tTitle").value,description:document.getElementById("tDesc").value,rewardMn:document.getElementById("tMn").value,url:document.getElementById("tUrl").value,type:"link"})}),await window.setAdminTab("tasks")};window.delTask=async e=>{await i(`/admin/tasks/${e}`,{method:"DELETE"}),await window.setAdminTab("tasks")};window.saveSettings=async()=>{await i("/admin/settings",{method:"POST",body:JSON.stringify({depositRateMn:document.getElementById("sDepositRate").value,dailyMineRate:document.getElementById("sMineRate").value,referralBonus:document.getElementById("sRefBonus").value,referralPercent:document.getElementById("sRefPct").value})}),await N(),o("Settings saved!")};k();
