import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePriceAlert,
  summariseComparison,
  summariseFundingRows,
  summariseOrderBookDepth,
  summariseWalletRisk,
} from '../dist/analytics.js';
import {
  comparisonSummaryEmbed,
  orderBookSummaryEmbed,
  walletRiskEmbed,
} from '../dist/index.js';

function assertValidEmbed(embed) {
  const json = embed.toJSON();
  const titleLen = json.title?.length ?? 0;
  const descLen = json.description?.length ?? 0;
  const fieldsLen = (json.fields ?? []).reduce((sum, f) => sum + f.name.length + f.value.length, 0);
  assert.ok(titleLen <= 256, 'embed title exceeds 256 chars');
  assert.ok(descLen <= 4096, 'embed description exceeds 4096 chars');
  assert.ok(titleLen + descLen + fieldsLen <= 6000, 'embed total exceeds 6000 chars');
  return json;
}

describe('crypto-discord-bot/analytics', () => {
  it('summarises multi-exchange comparison results and handles empty results', () => {
    const empty = summariseComparison({
      symbol: 'BTC',
      tickers: [],
      errors: [{ exchange: 'htx', message: 'timeout' }],
    });
    assert.equal(empty.exchangeCount, 0);
    assert.equal(empty.errorCount, 1);
    assert.equal(empty.tightestSpread, null);
    assert.equal(empty.medianMid, null);
    const emptyJson = assertValidEmbed(comparisonSummaryEmbed(empty));
    assert.match(emptyJson.description ?? '', /No exchange quotes available/);

    const summary = summariseComparison({
      symbol: 'BTC',
      tickers: [
        { exchange: 'hyperliquid', market: 'BTC-PERP', symbol: 'BTC', bestBid: 100000, bestAsk: 100010, midPrice: 100005, spreadBps: 1.0, latencyMs: 42 },
        { exchange: 'binance', market: 'BTCUSDT', symbol: 'BTC', bestBid: 100020, bestAsk: 100025, midPrice: 100022.5, spreadBps: 0.5, latencyMs: 65 },
        { exchange: 'okx', market: 'BTC-USDT', symbol: 'BTC', bestBid: 99990, bestAsk: 100010, midPrice: 100000, spreadBps: 2.0, latencyMs: 30 },
      ],
      errors: [],
    });

    assert.equal(summary.exchangeCount, 3);
    assert.equal(summary.tightestSpread?.exchange, 'binance');
    assert.equal(summary.highestBid?.exchange, 'binance');
    assert.equal(summary.lowestAsk?.exchange, 'hyperliquid');
    assert.equal(summary.fastestExchange?.exchange, 'okx');
    assert.equal(summary.medianMid, 100005);
    assert.equal(summary.crossExchangeEdgeBps, 1.0);
    assert.equal(summary.midDispersionBps, 2.25);

    const json = assertValidEmbed(comparisonSummaryEmbed(summary));
    assert.match(json.title ?? '', /BTC market summary/);
    assert.ok((json.fields ?? []).length >= 4);
  });

  it('computes order book notional depth and imbalance ratio', () => {
    const summary = summariseOrderBookDepth(
      {
        exchange: 'hyperliquid',
        market: 'ETH-PERP',
        symbol: 'ETH',
        bids: [
          { price: 3000, size: 10 },
          { price: 2999, size: 10 },
        ],
        asks: [
          { price: 3001, size: 5 },
          { price: 3002, size: 5 },
        ],
        latencyMs: 25,
        timestampMs: 1730000000000,
      },
      2,
    );

    assert.equal(summary.levelsUsed, 2);
    assert.equal(summary.bestBid, 3000);
    assert.equal(summary.bestAsk, 3001);
    assert.equal(summary.bidNotionalUsd, 59990);
    assert.equal(summary.askNotionalUsd, 30015);
    assert.equal(summary.totalNotionalUsd, 90005);
    assert.ok(summary.imbalanceRatio > 0.33 && summary.imbalanceRatio < 0.34);

    const json = assertValidEmbed(orderBookSummaryEmbed(summary));
    assert.match(json.title ?? '', /ETH-PERP depth summary/);
  });

  it('summarises Hyperliquid perpetual funding rows including empty input', () => {
    const empty = summariseFundingRows([]);
    assert.equal(empty.count, 0);
    assert.equal(empty.averageAnnualisedPct, null);
    assert.equal(empty.highestPositive, null);
    assert.equal(empty.mostNegative, null);

    const summary = summariseFundingRows([
      { coin: 'BTC', markPrice: 95000, oraclePrice: 95000, midPrice: 95000, fundingRate1h: 0.00002, fundingRateAnnualisedPct: 17.52, openInterest: 1000, dayNotionalVolumeUsd: 2_000_000_000 },
      { coin: 'ETH', markPrice: 3200, oraclePrice: 3200, midPrice: 3200, fundingRate1h: -0.00001, fundingRateAnnualisedPct: -8.76, openInterest: 5000, dayNotionalVolumeUsd: 1_000_000_000 },
      { coin: 'SOL', markPrice: 180, oraclePrice: 180, midPrice: 180, fundingRate1h: 0.00004, fundingRateAnnualisedPct: 35.04, openInterest: 20000, dayNotionalVolumeUsd: 500_000_000 },
    ]);

    assert.equal(summary.count, 3);
    assert.equal(summary.positiveCount, 2);
    assert.equal(summary.negativeCount, 1);
    assert.equal(summary.highestPositive?.coin, 'SOL');
    assert.equal(summary.mostNegative?.coin, 'ETH');
    assert.equal(summary.totalDayNotionalVolumeUsd, 3_500_000_000);
    assert.equal(summary.averageAnnualisedPct, 14.6);
  });

  it('evaluates above and below price alerts and rejects invalid observed prices', () => {
    const above = evaluatePriceAlert(
      { id: 'hl-1', channelId: '123', coin: 'BTC', direction: 'above', targetPrice: 100000, createdAt: '2026-12-22T00:00:00Z' },
      101000,
    );
    assert.equal(above.triggered, true);
    assert.equal(above.distanceAbs, 1000);
    assert.equal(above.distancePct, 1);

    const below = evaluatePriceAlert(
      { id: 'hl-2', channelId: '123', coin: 'ETH', direction: 'below', targetPrice: 3000, createdAt: '2026-12-22T00:00:00Z' },
      3050,
    );
    assert.equal(below.triggered, false);
    assert.equal(below.distanceAbs, 50);

    assert.throws(() => evaluatePriceAlert(
      { id: 'hl-3', channelId: '123', coin: 'SOL', direction: 'above', targetPrice: 200, createdAt: '2026-12-22T00:00:00Z' },
      0,
    ));
  });

  it('summarises Hyperliquid wallet risk and builds a valid Discord embed', () => {
    const summary = summariseWalletRisk({
      address: '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303',
      network: 'mainnet',
      accountValue: 100000,
      totalNotional: 250000,
      totalMarginUsed: 25000,
      withdrawable: 75000,
      openOrderCount: 3,
      positions: [
        { coin: 'BTC', side: 'LONG', size: 2, entryPx: 90000, markPx: 100000, positionValue: 200000, unrealizedPnl: 20000, returnOnEquityPct: 40, leverage: '5x cross', liquidationPx: 80000 },
        { coin: 'ETH', side: 'SHORT', size: 15, entryPx: 3400, markPx: 3333.33, positionValue: 50000, unrealizedPnl: 1000, returnOnEquityPct: 10, leverage: '5x cross', liquidationPx: 4000 },
      ],
    });

    assert.equal(summary.marginUtilisationPct, 25);
    assert.equal(summary.grossNotionalUsd, 250000);
    assert.equal(summary.netExposureUsd, 150000);
    assert.equal(summary.totalUnrealizedPnl, 21000);
    assert.equal(summary.longCount, 1);
    assert.equal(summary.shortCount, 1);
    assert.equal(summary.largestPositionCoin, 'BTC');
    assert.equal(summary.closestLiquidationDistancePct, 20);

    const json = assertValidEmbed(walletRiskEmbed(summary));
    assert.match(json.title ?? '', /Hyperliquid wallet risk/);
    assert.ok((json.fields ?? []).length >= 6);
  });
});
