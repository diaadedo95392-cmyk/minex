import { TonClient, WalletContractV4, internal, toNano, fromNano } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { Address } from '@ton/core';

let client = null;
let wallet = null;
let keyPair = null;
let walletContract = null;

async function initTon() {
  const rpc = process.env.TON_RPC || 'https://toncenter.com/api/v2/jsonRPC';
  client = new TonClient({ endpoint: rpc });

  const mnemonic = process.env.WALLET_MNEMONIC;
  if (!mnemonic) {
    console.warn('No WALLET_MNEMONIC set');
    return;
  }

  keyPair = await mnemonicToPrivateKey(mnemonic.split(' '));
  wallet = WalletContractV4.create({ workchain: 0, publicKey: keyPair.publicKey });
  walletContract = client.open(wallet);
  console.log('TON wallet:', wallet.address.toString({ bounceable: false }));
}

async function getWalletBalance() {
  if (!walletContract) return 0;
  try {
    const bal = await walletContract.getBalance();
    return parseFloat(fromNano(bal));
  } catch {
    return 0;
  }
}

async function sendTon(toAddress, amountTon, comment = '') {
  if (!walletContract || !keyPair) throw new Error('Wallet not initialized');

  const seqno = await walletContract.getSeqno();
  const addr = Address.parse(toAddress);

  await walletContract.sendTransfer({
    seqno,
    secretKey: keyPair.secretKey,
    messages: [
      internal({
        to: addr,
        value: toNano(amountTon.toFixed(9)),
        body: comment,
        bounce: false
      })
    ]
  });

  return { success: true, seqno };
}

async function getRecentTransactions(address, limit = 20) {
  if (!client) return [];
  try {
    const addr = Address.parse(address);
    const txs = await client.getTransactions(addr, { limit });
    return txs;
  } catch (e) {
    console.error('getTransactions error:', e.message);
    return [];
  }
}

function parseComment(tx) {
  try {
    const inMsg = tx.inMessage;
    if (!inMsg) return null;
    const body = inMsg.body;
    if (!body) return null;
    const slice = body.beginParse();
    if (slice.remainingBits < 32) return null;
    const op = slice.loadUint(32);
    if (op === 0) {
      return slice.loadStringTail();
    }
    return null;
  } catch {
    return null;
  }
}

function getAmountTon(tx) {
  try {
    const inMsg = tx.inMessage;
    if (!inMsg?.info?.value?.coins) return 0;
    return parseFloat(fromNano(inMsg.info.value.coins));
  } catch {
    return 0;
  }
}

export {
  initTon,
  getWalletBalance,
  sendTon,
  getRecentTransactions,
  parseComment,
  getAmountTon,
  wallet
};
