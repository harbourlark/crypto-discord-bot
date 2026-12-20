import type { APIEmbed } from 'discord.js';
import { commandJson } from './commands.js';
import { alertsEmbed, exchangesEmbed, fundingEmbed, orderBookEmbed, positionsEmbed, priceEmbed } from './embeds.js';
import { compareTickers, EXCHANGE_DESCRIPTORS, fetchExchangeOrderBook } from './exchanges.js';
import { fetchHyperliquidFunding, fetchHyperliquidWallet, HyperliquidAlertWatcher } from './hyperliquid.js';
import type { TriggeredPriceAlert } from './types.js';

// Hyperliquidity Provider (HLP) vault, a long-running public Hyperliquid address
const SAMPLE_ADDRESS = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303';

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`);
}

function validEmbed(embed: APIEmbed): boolean {
  const fields = embed.fields ?? [];
  const size = JSON.stringify(embed).length;
  return (
    Boolean(embed.title) &&
    (embed.title?.length ?? 0) <= 256 &&
    (embed.description?.length ?? 0) <= 4096 &&
    fields.length <= 25 &&
    fields.every((f) => f.name.length > 0 && f.name.length <= 256 && f.value.length > 0 && f.value.length <= 1024) &&
    size <= 6000
  );
}

const commands = commandJson();
check('slash command JSON', commands.length === 8 && commands.every((c) => /^[a-z]{1,32}$/.test(c.name)), commands.map((c) => '/' + c.name).join(' '));
check('/exchanges embed', validEmbed(exchangesEmbed().toJSON()) && EXCHANGE_DESCRIPTORS.length === 10, `${EXCHANGE_DESCRIPTORS.length} exchanges`);
check('/alerts embed', validEmbed(alertsEmbed([]).toJSON()));

let price = await compareTickers('BTC');
if (price.errors.length > 0) {
  console.log(`Retrying /price once after: ${price.errors.map((e) => `${e.exchange} (${e.message})`).join(', ')}`);
  price = await compareTickers('BTC');
}
const priceJson = priceEmbed(price).toJSON();
check(
  '/price BTC',
  price.tickers.length === 10 && validEmbed(priceJson),
  `${price.tickers.length}/10 exchanges, ` + price.tickers.map((t) => `${t.exchange} ${t.midPrice.toFixed(2)}`).join(', '),
);

const funding = await fetchHyperliquidFunding(['BTC', 'ETH', 'SOL', 'HYPE']);
check(
  '/funding',
  funding.length >= 3 && validEmbed(fundingEmbed(funding).toJSON()),
  funding.map((r) => `${r.coin} ${(r.fundingRate1h * 100).toFixed(4)}%/h APR ${r.fundingRateAnnualisedPct}%`).join(', '),
);

const book = await fetchExchangeOrderBook('hyperliquid', 'ETH', 10);
const bid = book.bids[0]?.price ?? 0;
const ask = book.asks[0]?.price ?? 0;
check(
  '/orderbook ETH',
  book.bids.length > 0 && book.asks.length > 0 && ask > bid && validEmbed(orderBookEmbed(book).toJSON()),
  `${book.bids.length}x${book.asks.length} levels, bid ${bid} ask ${ask}, spread ${(((ask - bid) / ((ask + bid) / 2)) * 10_000).toFixed(2)} bps`,
);

const wallet = await fetchHyperliquidWallet(SAMPLE_ADDRESS);
check(
  '/positions',
  wallet.accountValue > 0 && validEmbed(positionsEmbed(wallet).toJSON()),
  `account value $${Math.round(wallet.accountValue).toLocaleString('en-GB')}, ${wallet.positions.length} open positions`,
);

const triggered = await new Promise<TriggeredPriceAlert | null>((resolve) => {
  const timer = setTimeout(() => {
    watcher.close();
    resolve(null);
  }, 20_000);
  const watcher = new HyperliquidAlertWatcher({
    onTrigger: (alert) => {
      clearTimeout(timer);
      watcher.close();
      resolve(alert);
    },
    onError: (err) => console.error('WebSocket error:', err),
  });
  // A target of 1 is always below the live BTC mid, so the first allMids tick must trigger it
  void watcher.addAlert('smoke', 'BTC', 'above', 1);
});
check('WebSocket allMids alert', triggered !== null, triggered ? `BTC mid ${triggered.observedPrice} triggered ${triggered.id}` : 'no tick within 20s');

console.log(failures === 0 ? 'Smoke test passed' : `Smoke test failed (${failures})`);
process.exit(failures === 0 ? 0 : 1);
