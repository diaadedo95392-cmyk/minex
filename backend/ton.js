import { TonClient, WalletContractV4, internal, toNano, fromNano } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { Address } from '@ton/core';

let client = null;
let wallet = null;
let keyPair = null;
let walletContract = null;
let activeRpc = '';

const DEFAULT_RPCS = [
  'https://toncenter.com/api/v2/jsonRPC',
  'https://mainnet-v4.tonhubapi.com/jsonRPC'
];

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function rpcList() {
  const custom = process.env.TON_RPC?.trim();
  const list = custom ? [custom, ...DEFAULT_RPCS] : DEFAULT_RPCS;
  return [...new Set(list.filter(Boolean))];
}

function isRateLimitError(err) {
  const msg = String(err?.message || err || '');
  return /429|too many requests|rate limit/i.test(msg);
}

export function formatTonError(err) {
  const msg = String(err?.message || err || 'Unknown error');
  if (isRateLimitError(err)) {
    return 'TON API rate limit — add TON_API_KEY (free key from toncenter.com) in Vercel env vars, wait 1 min, retry';
  }
  if (/wallet not initialized/i.test(msg)) {
    return 'Hot wallet not configured — check WALLET_MNEMONIC on server';
  }
  return msg;
}

function buildEndpoint(endpoint) {
  const apiKey = process.env.TON_API_KEY?.trim();
  if (!apiKey || !endpoint.includes('toncenter.com') || endpoint.includes('api_key=')) {
    return endpoint;
  }
  const sep = endpoint.includes('?') ? '&' : '?';
  return `${endpoint}${sep}api_key=${encodeURIComponent(apiKey)}`;
}

async function createClient(endpoint) {
  const apiKey = process.env.TON_API_KEY?.trim();
  const url = buildEndpoint(endpoint);
  return new TonClient({
    endpoint: url,
    apiKey: apiKey || undefined
  });
}

async function initTon() {
  const mnemonic = process.env.WALLET_MNEMONIC?.trim();
  if (!mnemonic) {
    console.warn('No WALLET_MNEMONIC set');
    return;
  }

  keyPair = await mnemonicToPrivateKey(mnemonic.split(/\s+/));
  wallet = WalletContractV4.create({ workchain: 0, publicKey: keyPair.publicKey });

  for (const endpoint of rpcList()) {
    try {
      client = await createClient(endpoint);
      walletContract = client.open(wallet);
      await walletContract.getBalance();
      activeRpc = endpoint;
      console.log('TON wallet:', wallet.address.toString({ bounceable: false }));
      console.log('TON RPC:', endpoint);
      return;
    } catch (e) {
      console.warn('TON RPC failed:', endpoint, e.message);
      client = null;
      walletContract = null;
    }
  }

  throw new Error('Could not connect to any TON RPC endpoint');
}

async function withTonRetry(fn, retries = 6) {
  let lastErr;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (!isRateLimitError(e) || attempt >= retries - 1) break;
      await sleep(2000 * (attempt + 1));
    }
  }
  throw lastErr;
}

export async function ensureTonReady() {
  if (walletContract && keyPair) return true;
  await initTon();
  return !!(walletContract && keyPair);
}

async function getWalletBalance() {
  if (!walletContract) return 0;
  try {
    const bal = await withTonRetry(() => walletContract.getBalance());
    return parseFloat(fromNano(bal));
  } catch {
    return 0;
  }
}

async function sendTon(toAddress, amountTon, comment = '') {
  if (!walletContract || !keyPair) throw new Error('Wallet not initialized');

  const seqno = await withTonRetry(() => walletContract.getSeqno());
  const addr = Address.parse(toAddress);

  await withTonRetry(() =>
    walletContract.sendTransfer({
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
    })
  );

  return { success: true, seqno };
}

async function getRecentTransactions(address, limit = 20) {
  if (!client) return [];
  try {
    const addr = Address.parse(address);
    const txs = await withTonRetry(() => client.getTransactions(addr, { limit }));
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
  ensureTonReady,
  getWalletBalance,
  sendTon,
  getRecentTransactions,
  parseComment,
  getAmountTon,
  wallet
};
