import {
  findUserByMemo,
  creditDeposit,
  getSetting
} from './db.js';
import {
  getRecentTransactions,
  parseComment,
  getAmountTon
} from './ton.js';

let lastLt = new Map();
let notifyBot = null;

export function setDepositNotifier(fn) {
  notifyBot = fn;
}

export async function checkDeposits() {
  const address = process.env.DEPOSIT_ADDRESS;
  if (!address) return;

  const rate = Number(process.env.DEPOSIT_RATE_MN || 1000);
  const txs = await getRecentTransactions(address, 30);

  for (const tx of txs) {
    const hash = tx.hash().toString('hex');
    const comment = parseComment(tx);
    const amountTon = getAmountTon(tx);
    if (amountTon <= 0) continue;

  let memo = comment?.trim() || '';
  if (!memo) continue;

    const user = findUserByMemo(memo);
    if (!user) continue;

    const amountMn = amountTon * rate;
    const credited = creditDeposit(user.telegram_id, amountTon, amountMn, memo, hash);
    if (credited && notifyBot) {
      notifyBot(user.telegram_id, amountTon, amountMn);
    }
  }
}

export function startDepositMonitor() {
  setInterval(() => {
    checkDeposits().catch(e => console.error('Deposit monitor:', e.message));
  }, 30000);
  console.log('Deposit monitor started (30s interval)');
}
