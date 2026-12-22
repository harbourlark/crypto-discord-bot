import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import type { APIEmbed } from 'discord.js';
import {
  summariseComparison,
  summariseFundingRows,
  summariseOrderBookDepth,
  summariseWalletRisk,
} from './analytics.js';
import { clearClientCache, getHyperliquidClient, getPublicClient, publicClientCacheSize } from './clients.js';
import { commandJson } from './commands.js';
import {
  exchangesEmbed,
  fundingEmbed,
  orderBookEmbed,
  positionsEmbed,
  priceEmbed,
  comparisonSummaryEmbed,
  orderBookSummaryEmbed,
  walletRiskEmbed,
} from './embeds.js';
import { compareTickers, fetchExchangeOrderBook } from './exchanges.js';
import {
  fetchHyperliquidFunding,
  fetchHyperliquidWallet,
  HyperliquidAlertWatcher,
} from './hyperliquid.js';
import type { TriggeredPriceAlert } from './types.js';
import { dedupeExchanges, validatePositiveNumber, validateRange, validateSymbol } from './validation.js';

const SAMPLE_ADDRESS = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303';

let failures = 0;

function check(label: string, ok: boolean, detail: string): void {
  const status = ok ? 'PASS' : 'FAIL';
  console.log(`[${status}] ${label}: ${detail}`);
  if (!ok) failures++;
}

function expectThrows(label: string, fn: () => unknown): void {
  try {
    fn();
    check(label, false, 'expected error, none thrown');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    check(label, true, msg);
  }
}

async function expectRejects(label: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
    check(label, false, 'expected rejection, resolved instead');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    check(label, true, msg);
  }
}

function validEmbed(embed: APIEmbed): boolean {
  const titleLen = embed.title?.length ?? 0;
  const descLen = embed.description?.length ?? 0;
  const fieldsLen = (embed.fields ?? []).reduce((sum, f) => sum + f.name.length + f.value.length, 0);
  return titleLen <= 256 && descLen <= 4096 && titleLen + descLen + fieldsLen <= 6000;
}

// 1. Slash commands & static embeds
const commands = commandJson();
check('command definitions', commands.length === 8, `${commands.length} slash commands`);
check('/exchanges embed', validEmbed(exchangesEmbed().toJSON()), '10 active Siebly SDKs');

// 2. Client cache reuse & clear
clearClientCache();
const hlA = getHyperliquidClient(false);
const hlB = getHyperliquidClient(false);
const hlTest = getHyperliquidClient(true);
const binA = getPublicClient('binance');
const binB = getPublicClient('binance');
check(
  'client cache reuse',
  hlA === hlB && hlA !== hlTest && binA === binB && publicClientCacheSize() === 3,
  `cacheSize=${publicClientCacheSize()} (mainnet/testnet isolated)`,
);
clearClientCache();
check('client cache clear', publicClientCacheSize() === 0, 'cleared to 0');

// 3. Input validation & exchange deduplication
check('validateSymbol', validateSymbol('  btc-usdt ') === 'BTC' && validateSymbol('eth-perp') === 'ETH', 'normalised BTC and ETH');
const deduped = dedupeExchanges(['hyperliquid', 'binance', 'hyperliquid', 'kraken']);
check('dedupeExchanges', deduped.length === 3 && deduped[0] === 'hyperliquid' && deduped[2] === 'kraken', deduped.join(', '));
expectThrows('reject empty symbol', () => validateSymbol('   '));
expectThrows('reject bad symbol chars', () => validateSymbol('BTC$!'));
expectThrows('reject out-of-range depth', () => validateRange(0, 'depth', 1, 100));
expectThrows('reject non-positive price', () => validatePositiveNumber(-5, 'targetPrice'));
await expectRejects('reject invalid EVM address', () => fetchHyperliquidWallet('0x1234'));

// 4. CLI flags (--help, --version, unknown flag exit code 2)
const distIndex = resolve(dirname(fileURLToPath(import.meta.url)), 'index.js');
const helpRun = spawnSync(process.execPath, [distIndex, '--help'], { encoding: 'utf8' });
check('CLI --help', helpRun.status === 0 && helpRun.stdout.includes('Usage:'), `exit=${helpRun.status}`);
const verRun = spawnSync(process.execPath, [distIndex, '--version'], { encoding: 'utf8' });
check('CLI --version', verRun.status === 0 && /^\d+\.\d+\.\d+/.test(verRun.stdout.trim()), `version=${verRun.stdout.trim()}`);
const badArgRun = spawnSync(process.execPath, [distIndex, '--unknown-flag'], { encoding: 'utf8' });
check('CLI unknown flag exit 2', badArgRun.status === 2, `exit=${badArgRun.status}`);

// 5. Live 10-exchange mainnet price comparison
const price = await compareTickers('BTC');
check(
  '/price BTC',
  price.tickers.length === 10 && validEmbed(priceEmbed(price).toJSON()),
  `${price.tickers.length}/10 exchanges, ` + price.tickers.map((t) => `${t.exchange} ${t.midPrice.toFixed(2)}`).join(', '),
);

// 6. Live Hyperliquid funding
const funding = await fetchHyperliquidFunding(['BTC', 'ETH', 'SOL', 'HYPE']);
check(
  '/funding',
  funding.length >= 3 && validEmbed(fundingEmbed(funding).toJSON()),
  funding.map((r) => `${r.coin} ${(r.fundingRate1h * 100).toFixed(4)}%/h APR ${r.fundingRateAnnualisedPct}%`).join(', '),
);

// 7. Live Hyperliquid order book
const book = await fetchExchangeOrderBook('hyperliquid', 'ETH', 10);
const bid = book.bids[0]?.price ?? 0;
const ask = book.asks[0]?.price ?? 0;
check(
  '/orderbook ETH',
  book.bids.length > 0 && book.asks.length > 0 && ask > bid && validEmbed(orderBookEmbed(book).toJSON()),
  `${book.bids.length}x${book.asks.length} levels, bid ${bid} ask ${ask}, spread ${(((ask - bid) / ((ask + bid) / 2)) * 10_000).toFixed(2)} bps`,
);

// 8. Live Hyperliquid read-only wallet overview
const wallet = await fetchHyperliquidWallet(SAMPLE_ADDRESS);
check(
  '/positions',
  wallet.accountValue > 0 && validEmbed(positionsEmbed(wallet).toJSON()),
  `account value $${Math.round(wallet.accountValue).toLocaleString('en-GB')}, ${wallet.positions.length} open positions`,
);

// 8b. Live analytics & summary embeds across live mainnet payloads
const cmpSummary = summariseComparison(price);
check(
  'analytics comparison summary',
  cmpSummary.exchangeCount === 10 && cmpSummary.medianMid !== null && validEmbed(comparisonSummaryEmbed(cmpSummary).toJSON()),
  `median ${cmpSummary.medianMid?.toFixed(2)}, tightest ${cmpSummary.tightestSpread?.exchange ?? 'n/a'} (${cmpSummary.tightestSpread?.value ?? 0} bps)`,
);

const fundSummary = summariseFundingRows(funding);
check(
  'analytics funding summary',
  fundSummary.count >= 3 && fundSummary.averageAnnualisedPct !== null,
  `${fundSummary.count} markets, avg APR ${fundSummary.averageAnnualisedPct}%`,
);

const depthSummary = summariseOrderBookDepth(book, 10);
check(
  'analytics order book depth',
  depthSummary.totalNotionalUsd > 0 && validEmbed(orderBookSummaryEmbed(depthSummary).toJSON()),
  `bid ${depthSummary.bidNotionalUsd.toFixed(0)} vs ask ${depthSummary.askNotionalUsd.toFixed(0)}, imbalance ${(depthSummary.imbalanceRatio * 100).toFixed(1)}%`,
);

const riskSummary = summariseWalletRisk(wallet);
check(
  'analytics wallet risk',
  riskSummary.accountValue > 0 && validEmbed(walletRiskEmbed(riskSummary).toJSON()),
  `margin util ${riskSummary.marginUtilisationPct}%, gross ${Math.round(riskSummary.grossNotionalUsd).toLocaleString('en-GB')}`,
);

// 9. Live Hyperliquid WebSocket allMids alert + clean teardown
let watcherClosed = false;
const triggered = await new Promise<TriggeredPriceAlert | null>((resolvePromise) => {
  const timer = setTimeout(() => {
    watcher.close();
    watcherClosed = !watcher.isConnected();
    resolvePromise(null);
  }, 20_000);
  const watcher = new HyperliquidAlertWatcher({
    onTrigger: (alert) => {
      clearTimeout(timer);
      watcher.close();
      watcherClosed = !watcher.isConnected();
      resolvePromise(alert);
    },
    onError: (err) => console.error('WebSocket error:', err),
  });
  void watcher.addAlert('smoke', 'BTC', 'above', 1);
});
check(
  'WebSocket allMids alert',
  triggered !== null && watcherClosed,
  triggered ? `BTC mid ${triggered.observedPrice} triggered ${triggered.id}, ws closed` : 'no tick within 20s',
);

console.log(failures === 0 ? 'Smoke test passed' : `Smoke test failed (${failures})`);
process.exit(failures === 0 ? 0 : 1);
