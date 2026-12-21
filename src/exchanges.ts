import { getPublicClient } from './clients.js';
import {
  ALL_EXCHANGES,
  type BookLevel,
  type CompareTickersResult,
  type ExchangeDescriptor,
  type ExchangeId,
  type ExchangeTicker,
  type NormalizedOrderBook,
} from './types.js';
import {
  dedupeExchanges,
  validatePositiveNumber,
  validateRange,
  validateSymbol,
} from './validation.js';

export const EXCHANGE_DESCRIPTORS: readonly ExchangeDescriptor[] = [
  { id: 'hyperliquid', name: 'Hyperliquid', sdk: '@siebly/hyperliquid-api', marketFormat: 'BTC-PERP' },
  { id: 'binance', name: 'Binance', sdk: 'binance', marketFormat: 'BTCUSDT' },
  { id: 'bybit', name: 'Bybit', sdk: 'bybit-api', marketFormat: 'BTCUSDT' },
  { id: 'okx', name: 'OKX', sdk: 'okx-api', marketFormat: 'BTC-USDT' },
  { id: 'bitget', name: 'Bitget', sdk: 'bitget-api', marketFormat: 'BTCUSDT' },
  { id: 'kucoin', name: 'KuCoin', sdk: 'kucoin-api', marketFormat: 'BTC-USDT' },
  { id: 'gateio', name: 'Gate.io', sdk: 'gateio-api', marketFormat: 'BTC_USDT' },
  { id: 'coinbase', name: 'Coinbase', sdk: 'coinbase-api', marketFormat: 'BTC-USD' },
  { id: 'kraken', name: 'Kraken', sdk: '@siebly/kraken-api', marketFormat: 'XBTUSD' },
  { id: 'htx', name: 'HTX', sdk: '@siebly/htx-api', marketFormat: 'btcusdt' },
];

export function isExchangeId(value: string): value is ExchangeId {
  return (ALL_EXCHANGES as readonly string[]).includes(value);
}

export function normalizeBase(symbol: string): string {
  return validateSymbol(symbol);
}

function parseTupleLevels(rows: ReadonlyArray<ReadonlyArray<string | number>>): BookLevel[] {
  const levels: BookLevel[] = [];
  for (const row of rows) {
    const price = Number(row[0]);
    const size = Number(row[1]);
    if (Number.isFinite(price) && Number.isFinite(size) && price > 0 && size > 0) {
      levels.push({ price, size });
    }
  }
  return levels;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function fetchExchangeOrderBook(
  exchange: ExchangeId,
  rawSymbol: string,
  depth = 10,
): Promise<NormalizedOrderBook> {
  if (!isExchangeId(exchange)) {
    throw new Error(`Unsupported exchange: ${String(exchange)}`);
  }
  const base = validateSymbol(rawSymbol);
  const safeDepth = validateRange(depth, 'depth', 1, 100);
  const started = performance.now();

  switch (exchange) {
    case 'hyperliquid': {
      const client = getPublicClient('hyperliquid');
      const book = await client.getOrderBook({ coin: base });
      if (!book || !book.levels) {
        throw new Error(`No order book returned for ${base} on Hyperliquid`);
      }
      const [rawBids, rawAsks] = book.levels;
      return {
        exchange,
        market: `${base}-PERP`,
        symbol: base,
        bids: rawBids.slice(0, safeDepth).map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        asks: rawAsks.slice(0, safeDepth).map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'binance': {
      const client = getPublicClient('binance');
      const market = `${base}USDT`;
      const book = await client.getOrderBook({ symbol: market, limit: safeDepth });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(book.bids).slice(0, safeDepth),
        asks: parseTupleLevels(book.asks).slice(0, safeDepth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'bybit': {
      const client = getPublicClient('bybit');
      const market = `${base}USDT`;
      const res = await client.getOrderbook({
        category: 'spot',
        symbol: market,
        limit: safeDepth,
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.result.b).slice(0, safeDepth),
        asks: parseTupleLevels(res.result.a).slice(0, safeDepth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'okx': {
      const client = getPublicClient('okx');
      const market = `${base}-USDT`;
      const books = await client.getOrderBook({ instId: market, sz: String(safeDepth) });
      const first = books[0];
      if (!first) {
        throw new Error(`No order book returned for ${market} on OKX`);
      }
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(first.bids).slice(0, safeDepth),
        asks: parseTupleLevels(first.asks).slice(0, safeDepth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'bitget': {
      const client = getPublicClient('bitget');
      const market = `${base}USDT`;
      const res = await client.getSpotOrderBookDepth({
        symbol: market,
        type: 'step0',
        limit: String(safeDepth),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.data.bids).slice(0, safeDepth),
        asks: parseTupleLevels(res.data.asks).slice(0, safeDepth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'kucoin': {
      const client = getPublicClient('kucoin');
      const market = `${base}-USDT`;
      const res = await client.getOrderBookLevel100({ symbol: market });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.data.bids).slice(0, safeDepth),
        asks: parseTupleLevels(res.data.asks).slice(0, safeDepth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'gateio': {
      const client = getPublicClient('gateio');
      const market = `${base}_USDT`;
      const book = await client.getSpotOrderBook({
        currency_pair: market,
        limit: safeDepth,
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(book.bids).slice(0, safeDepth),
        asks: parseTupleLevels(book.asks).slice(0, safeDepth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'coinbase': {
      const client = getPublicClient('coinbase');
      const market = `${base}-USD`;
      const res = await client.getPublicProductBook({
        product_id: market,
        limit: safeDepth,
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: res.pricebook.bids
          .slice(0, safeDepth)
          .map((l) => ({ price: Number(l.price), size: Number(l.size) })),
        asks: res.pricebook.asks
          .slice(0, safeDepth)
          .map((l) => ({ price: Number(l.price), size: Number(l.size) })),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'kraken': {
      const client = getPublicClient('kraken');
      const krakenBase = base === 'BTC' ? 'XBT' : base;
      const market = `${krakenBase}USD`;
      const res = await client.getOrderBook({ pair: market, count: safeDepth });
      const pairKey = Object.keys(res.result)[0];
      if (!pairKey) {
        throw new Error(`No order book returned for ${market} on Kraken`);
      }
      const book = res.result[pairKey];
      return {
        exchange,
        market: pairKey,
        symbol: base,
        bids: parseTupleLevels(book.bids).slice(0, safeDepth),
        asks: parseTupleLevels(book.asks).slice(0, safeDepth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'htx': {
      const client = getPublicClient('htx');
      const market = `${base.toLowerCase()}usdt`;
      const res = await client.getMarketDepth({ symbol: market, type: 'step0', depth: 20 });
      return {
        exchange,
        market: market.toUpperCase(),
        symbol: base,
        bids: parseTupleLevels(res.tick.bids).slice(0, safeDepth),
        asks: parseTupleLevels(res.tick.asks).slice(0, safeDepth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }
  }
}

export function bookToTicker(book: NormalizedOrderBook): ExchangeTicker {
  const bestBid = book.bids[0]?.price;
  const bestAsk = book.asks[0]?.price;
  if (bestBid === undefined || bestAsk === undefined) {
    throw new Error(`Empty order book for ${book.market} on ${book.exchange}`);
  }
  const midPrice = (bestBid + bestAsk) / 2;
  return {
    exchange: book.exchange,
    market: book.market,
    symbol: book.symbol,
    bestBid,
    bestAsk,
    midPrice,
    spreadBps: Math.round(((bestAsk - bestBid) / midPrice) * 10_000 * 100) / 100,
    latencyMs: book.latencyMs,
  };
}

export async function fetchTicker(
  exchange: ExchangeId,
  symbol: string,
  timeoutMs = 10_000,
): Promise<ExchangeTicker> {
  const safeTimeout = validatePositiveNumber(timeoutMs, 'timeoutMs');
  const book = await withTimeout(
    fetchExchangeOrderBook(exchange, symbol, 5),
    safeTimeout,
    `${exchange} ticker`,
  );
  return bookToTicker(book);
}

export async function compareTickers(
  rawSymbol: string,
  exchanges: readonly ExchangeId[] = ALL_EXCHANGES,
  timeoutMs = 10_000,
): Promise<CompareTickersResult> {
  const symbol = validateSymbol(rawSymbol);
  const uniqueExchanges = dedupeExchanges(exchanges);
  const safeTimeout = validatePositiveNumber(timeoutMs, 'timeoutMs');

  const settled = await Promise.allSettled(
    uniqueExchanges.map((exchange) => fetchTicker(exchange, symbol, safeTimeout)),
  );

  const tickers: ExchangeTicker[] = [];
  const errors: Array<{ exchange: ExchangeId; message: string }> = [];

  settled.forEach((result, index) => {
    const exchange = uniqueExchanges[index];
    if (result.status === 'fulfilled') {
      tickers.push(result.value);
    } else {
      const message = result.reason instanceof Error ? result.reason.message : String(result.reason);
      errors.push({ exchange, message });
    }
  });

  tickers.sort((a, b) => b.midPrice - a.midPrice);
  return { symbol, tickers, errors };
}
