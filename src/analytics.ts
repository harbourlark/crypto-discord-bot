import type {
  CompareTickersResult,
  ExchangeId,
  HyperliquidFundingRow,
  HyperliquidWalletOverview,
  NormalizedOrderBook,
  PriceAlert,
} from './types.js';

export interface VenueMetric {
  exchange: ExchangeId;
  value: number;
}

export interface ComparisonSummary {
  symbol: string;
  exchangeCount: number;
  errorCount: number;
  tightestSpread: VenueMetric | null;
  lowestAsk: VenueMetric | null;
  highestBid: VenueMetric | null;
  fastestExchange: VenueMetric | null;
  medianMid: number | null;
  /** Basis points between the highest best bid and lowest best ask across venues (positive when crossed). */
  crossExchangeEdgeBps: number | null;
  /** Basis points between the highest and lowest mid price across venues. */
  midDispersionBps: number | null;
}

export interface OrderBookDepthSummary {
  exchange: ExchangeId;
  market: string;
  symbol: string;
  levelsUsed: number;
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadBps: number;
  bidNotionalUsd: number;
  askNotionalUsd: number;
  totalNotionalUsd: number;
  /** Order book notional imbalance in [-1, 1]: positive means heavier bid depth. */
  imbalanceRatio: number;
}

export interface FundingExtreme {
  coin: string;
  fundingRate1h: number;
  fundingRateAnnualisedPct: number;
}

export interface FundingSummary {
  count: number;
  averageAnnualisedPct: number | null;
  highestPositive: FundingExtreme | null;
  mostNegative: FundingExtreme | null;
  totalDayNotionalVolumeUsd: number;
  positiveCount: number;
  negativeCount: number;
}

export interface AlertEvaluation {
  alertId: string;
  coin: string;
  triggered: boolean;
  observedPrice: number;
  targetPrice: number;
  /** Signed absolute difference: observedPrice - targetPrice. */
  distanceAbs: number;
  /** Signed percentage difference relative to targetPrice. */
  distancePct: number;
}

export interface WalletRiskSummary {
  address: string;
  network: 'mainnet' | 'testnet';
  accountValue: number;
  marginUtilisationPct: number;
  grossNotionalUsd: number;
  netExposureUsd: number;
  totalUnrealizedPnl: number;
  longCount: number;
  shortCount: number;
  /** Smallest percentage move to a position's liquidation price across open positions, or null if none. */
  closestLiquidationDistancePct: number | null;
  largestPositionCoin: string | null;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? null;
  }
  const low = sorted[mid - 1];
  const high = sorted[mid];
  if (low === undefined || high === undefined) return null;
  return (low + high) / 2;
}

/**
 * Pure zero-network summary of a multi-exchange ticker comparison.
 */
export function summariseComparison(result: CompareTickersResult): ComparisonSummary {
  const tickers = result.tickers.filter(
    (t) =>
      Number.isFinite(t.bestBid) &&
      Number.isFinite(t.bestAsk) &&
      Number.isFinite(t.midPrice) &&
      t.bestBid > 0 &&
      t.bestAsk > 0 &&
      t.midPrice > 0,
  );

  if (tickers.length === 0) {
    return {
      symbol: result.symbol,
      exchangeCount: 0,
      errorCount: result.errors.length,
      tightestSpread: null,
      lowestAsk: null,
      highestBid: null,
      fastestExchange: null,
      medianMid: null,
      crossExchangeEdgeBps: null,
      midDispersionBps: null,
    };
  }

  let tightest = tickers[0]!;
  let lowestAsk = tickers[0]!;
  let highestBid = tickers[0]!;
  let fastest = tickers[0]!;
  let minMid = tickers[0]!.midPrice;
  let maxMid = tickers[0]!.midPrice;

  for (const ticker of tickers.slice(1)) {
    if (ticker.spreadBps < tightest.spreadBps) tightest = ticker;
    if (ticker.bestAsk < lowestAsk.bestAsk) lowestAsk = ticker;
    if (ticker.bestBid > highestBid.bestBid) highestBid = ticker;
    if (ticker.latencyMs < fastest.latencyMs) fastest = ticker;
    if (ticker.midPrice < minMid) minMid = ticker.midPrice;
    if (ticker.midPrice > maxMid) maxMid = ticker.midPrice;
  }

  const med = median(tickers.map((t) => t.midPrice));
  const edgeBps =
    lowestAsk.bestAsk > 0
      ? roundTo(((highestBid.bestBid - lowestAsk.bestAsk) / lowestAsk.bestAsk) * 10_000, 2)
      : null;
  const dispersionBps = minMid > 0 ? roundTo(((maxMid - minMid) / minMid) * 10_000, 2) : null;

  return {
    symbol: result.symbol,
    exchangeCount: tickers.length,
    errorCount: result.errors.length,
    tightestSpread: { exchange: tightest.exchange, value: roundTo(tightest.spreadBps, 2) },
    lowestAsk: { exchange: lowestAsk.exchange, value: lowestAsk.bestAsk },
    highestBid: { exchange: highestBid.exchange, value: highestBid.bestBid },
    fastestExchange: { exchange: fastest.exchange, value: fastest.latencyMs },
    medianMid: med === null ? null : roundTo(med, 6),
    crossExchangeEdgeBps: edgeBps,
    midDispersionBps: dispersionBps,
  };
}

/**
 * Pure zero-network depth and notional imbalance summary for a normalised order book.
 */
export function summariseOrderBookDepth(book: NormalizedOrderBook, depthLevels = 10): OrderBookDepthSummary {
  const limit = Math.max(1, Math.floor(depthLevels));
  const bids = book.bids.slice(0, limit);
  const asks = book.asks.slice(0, limit);
  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  const midPrice = bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : 0;
  const spreadBps = midPrice > 0 ? roundTo(((bestAsk - bestBid) / midPrice) * 10_000, 2) : 0;

  let bidNotionalUsd = 0;
  for (const level of bids) {
    if (Number.isFinite(level.price) && Number.isFinite(level.size) && level.price > 0 && level.size > 0) {
      bidNotionalUsd += level.price * level.size;
    }
  }

  let askNotionalUsd = 0;
  for (const level of asks) {
    if (Number.isFinite(level.price) && Number.isFinite(level.size) && level.price > 0 && level.size > 0) {
      askNotionalUsd += level.price * level.size;
    }
  }

  const totalNotionalUsd = bidNotionalUsd + askNotionalUsd;
  const imbalanceRatio =
    totalNotionalUsd > 0 ? roundTo((bidNotionalUsd - askNotionalUsd) / totalNotionalUsd, 4) : 0;

  return {
    exchange: book.exchange,
    market: book.market,
    symbol: book.symbol,
    levelsUsed: Math.max(bids.length, asks.length),
    bestBid,
    bestAsk,
    midPrice,
    spreadBps,
    bidNotionalUsd: roundTo(bidNotionalUsd, 2),
    askNotionalUsd: roundTo(askNotionalUsd, 2),
    totalNotionalUsd: roundTo(totalNotionalUsd, 2),
    imbalanceRatio,
  };
}

/**
 * Pure zero-network summary of Hyperliquid perpetual funding rows.
 */
export function summariseFundingRows(rows: readonly HyperliquidFundingRow[]): FundingSummary {
  if (rows.length === 0) {
    return {
      count: 0,
      averageAnnualisedPct: null,
      highestPositive: null,
      mostNegative: null,
      totalDayNotionalVolumeUsd: 0,
      positiveCount: 0,
      negativeCount: 0,
    };
  }

  let sumApr = 0;
  let totalVol = 0;
  let positiveCount = 0;
  let negativeCount = 0;
  let highestPositive: FundingExtreme | null = null;
  let mostNegative: FundingExtreme | null = null;

  for (const row of rows) {
    sumApr += row.fundingRateAnnualisedPct;
    if (Number.isFinite(row.dayNotionalVolumeUsd) && row.dayNotionalVolumeUsd > 0) {
      totalVol += row.dayNotionalVolumeUsd;
    }
    if (row.fundingRate1h > 0) {
      positiveCount++;
      if (!highestPositive || row.fundingRate1h > highestPositive.fundingRate1h) {
        highestPositive = {
          coin: row.coin,
          fundingRate1h: row.fundingRate1h,
          fundingRateAnnualisedPct: row.fundingRateAnnualisedPct,
        };
      }
    } else if (row.fundingRate1h < 0) {
      negativeCount++;
      if (!mostNegative || row.fundingRate1h < mostNegative.fundingRate1h) {
        mostNegative = {
          coin: row.coin,
          fundingRate1h: row.fundingRate1h,
          fundingRateAnnualisedPct: row.fundingRateAnnualisedPct,
        };
      }
    }
  }

  return {
    count: rows.length,
    averageAnnualisedPct: roundTo(sumApr / rows.length, 2),
    highestPositive,
    mostNegative,
    totalDayNotionalVolumeUsd: roundTo(totalVol, 2),
    positiveCount,
    negativeCount,
  };
}

/**
 * Pure zero-network evaluation of whether a price alert has triggered at an observed price.
 */
export function evaluatePriceAlert(alert: PriceAlert, observedPrice: number): AlertEvaluation {
  if (!Number.isFinite(observedPrice) || observedPrice <= 0) {
    throw new Error(`Invalid observedPrice: ${observedPrice}`);
  }
  const triggered =
    alert.direction === 'above'
      ? observedPrice >= alert.targetPrice
      : observedPrice <= alert.targetPrice;
  const distanceAbs = roundTo(observedPrice - alert.targetPrice, 6);
  const distancePct =
    alert.targetPrice > 0 ? roundTo(((observedPrice - alert.targetPrice) / alert.targetPrice) * 100, 4) : 0;

  return {
    alertId: alert.id,
    coin: alert.coin,
    triggered,
    observedPrice,
    targetPrice: alert.targetPrice,
    distanceAbs,
    distancePct,
  };
}

/**
 * Pure zero-network risk summary of a Hyperliquid wallet overview.
 */
export function summariseWalletRisk(wallet: HyperliquidWalletOverview): WalletRiskSummary {
  const marginUtilisationPct =
    wallet.accountValue > 0 ? roundTo((wallet.totalMarginUsed / wallet.accountValue) * 100, 2) : 0;

  let grossNotionalUsd = 0;
  let netExposureUsd = 0;
  let totalUnrealizedPnl = 0;
  let longCount = 0;
  let shortCount = 0;
  let closestLiquidationDistancePct: number | null = null;
  let largestPositionCoin: string | null = null;
  let largestPositionValue = -1;

  for (const pos of wallet.positions) {
    const absNotional = Math.abs(pos.positionValue);
    grossNotionalUsd += absNotional;
    netExposureUsd += pos.side === 'LONG' ? absNotional : -absNotional;
    totalUnrealizedPnl += pos.unrealizedPnl;

    if (pos.side === 'LONG') {
      longCount++;
    } else {
      shortCount++;
    }

    if (absNotional > largestPositionValue) {
      largestPositionValue = absNotional;
      largestPositionCoin = pos.coin;
    }

    const refPrice = pos.markPx ?? pos.entryPx;
    if (
      refPrice !== null &&
      pos.liquidationPx !== null &&
      Number.isFinite(refPrice) &&
      Number.isFinite(pos.liquidationPx) &&
      refPrice > 0 &&
      pos.liquidationPx > 0
    ) {
      const distPct = Math.abs((pos.liquidationPx - refPrice) / refPrice) * 100;
      if (closestLiquidationDistancePct === null || distPct < closestLiquidationDistancePct) {
        closestLiquidationDistancePct = roundTo(distPct, 2);
      }
    }
  }

  return {
    address: wallet.address,
    network: wallet.network,
    accountValue: roundTo(wallet.accountValue, 2),
    marginUtilisationPct,
    grossNotionalUsd: roundTo(grossNotionalUsd, 2),
    netExposureUsd: roundTo(netExposureUsd, 2),
    totalUnrealizedPnl: roundTo(totalUnrealizedPnl, 2),
    longCount,
    shortCount,
    closestLiquidationDistancePct,
    largestPositionCoin,
  };
}
