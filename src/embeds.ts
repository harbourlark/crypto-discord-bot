import { EmbedBuilder } from 'discord.js';
import type {
  ComparisonSummary,
  OrderBookDepthSummary,
  WalletRiskSummary,
} from './analytics.js';
import { EXCHANGE_DESCRIPTORS } from './exchanges.js';
import type {
  CompareTickersResult,
  HyperliquidFundingRow,
  HyperliquidWalletOverview,
  NormalizedOrderBook,
  PriceAlert,
  TriggeredPriceAlert,
} from './types.js';

const COLOUR = 0x2f80ed;
const FOOTER = { text: 'Data via Siebly SDKs - docs.siebly.com' };

export function fmtPrice(value: number): string {
  if (!Number.isFinite(value)) return 'n/a';
  const digits = value >= 1000 ? 2 : value >= 1 ? 4 : 6;
  return value.toLocaleString('en-GB', { maximumFractionDigits: digits });
}

export function fmtUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

function exchangeName(id: string): string {
  return EXCHANGE_DESCRIPTORS.find((d) => d.id === id)?.name ?? id;
}

export function priceEmbed(result: CompareTickersResult): EmbedBuilder {
  const sorted = [...result.tickers].sort((a, b) => a.midPrice - b.midPrice);
  const lines = sorted.map(
    (t) =>
      `**${exchangeName(t.exchange)}** \`${t.market}\`: ${fmtPrice(t.midPrice)} (spread ${t.spreadBps.toFixed(2)} bps, ${t.latencyMs} ms)`,
  );
  const embed = new EmbedBuilder()
    .setColor(COLOUR)
    .setTitle(`${result.symbol} price across ${result.tickers.length}/${EXCHANGE_DESCRIPTORS.length} exchanges`)
    .setDescription(lines.join('\n') || 'No exchange returned a price.')
    .setFooter(FOOTER)
    .setTimestamp();

  const low = sorted[0];
  const high = sorted[sorted.length - 1];
  if (low && high && sorted.length > 1) {
    const gapBps = ((high.midPrice - low.midPrice) / low.midPrice) * 10_000;
    embed.addFields({
      name: 'Cross-exchange gap',
      value: `Low ${exchangeName(low.exchange)} ${fmtPrice(low.midPrice)}, high ${exchangeName(high.exchange)} ${fmtPrice(high.midPrice)} (${gapBps.toFixed(1)} bps)`,
    });
  }
  if (result.errors.length > 0) {
    embed.addFields({
      name: 'Unavailable',
      value: result.errors.map((e) => `${exchangeName(e.exchange)}: ${e.message.slice(0, 80)}`).join('\n').slice(0, 1024),
    });
  }
  return embed;
}

export function fundingEmbed(rows: HyperliquidFundingRow[]): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(COLOUR)
    .setTitle('Hyperliquid perpetual funding')
    .setFooter(FOOTER)
    .setTimestamp();
  if (rows.length === 0) return embed.setDescription('No matching perpetual markets.');
  embed.addFields(
    rows.slice(0, 25).map((r) => ({
      name: r.coin,
      value: [
        `Funding 1h: ${(r.fundingRate1h * 100).toFixed(4)}% (APR ${r.fundingRateAnnualisedPct.toFixed(2)}%)`,
        `Mark ${fmtPrice(r.markPrice)} / Oracle ${fmtPrice(r.oraclePrice)}`,
        `OI ${fmtUsd(r.openInterest * r.markPrice)}, 24h vol ${fmtUsd(r.dayNotionalVolumeUsd)}`,
      ].join('\n'),
      inline: true,
    })),
  );
  return embed;
}

export function orderBookEmbed(book: NormalizedOrderBook): EmbedBuilder {
  const bestBid = book.bids[0]?.price ?? NaN;
  const bestAsk = book.asks[0]?.price ?? NaN;
  const mid = (bestBid + bestAsk) / 2;
  const spreadBps = ((bestAsk - bestBid) / mid) * 10_000;
  const side = (levels: NormalizedOrderBook['bids']): string =>
    levels.map((l) => `${fmtPrice(l.price)}  x  ${l.size}`).join('\n') || 'empty';
  return new EmbedBuilder()
    .setColor(COLOUR)
    .setTitle(`Hyperliquid ${book.market} order book`)
    .setDescription(`Mid ${fmtPrice(mid)}, spread ${spreadBps.toFixed(2)} bps (${book.latencyMs} ms)`)
    .addFields(
      { name: 'Asks', value: '```\n' + side([...book.asks].reverse()) + '\n```', inline: true },
      { name: 'Bids', value: '```\n' + side(book.bids) + '\n```', inline: true },
    )
    .setFooter(FOOTER)
    .setTimestamp();
}

export function positionsEmbed(wallet: HyperliquidWalletOverview): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(COLOUR)
    .setTitle('Hyperliquid wallet')
    .setDescription(`\`${wallet.address}\``)
    .addFields(
      { name: 'Account value', value: fmtUsd(wallet.accountValue), inline: true },
      { name: 'Margin used', value: fmtUsd(wallet.totalMarginUsed), inline: true },
      { name: 'Withdrawable', value: fmtUsd(wallet.withdrawable), inline: true },
    )
    .setFooter(FOOTER)
    .setTimestamp();
  const positions = [...wallet.positions].sort((a, b) => b.positionValue - a.positionValue);
  if (positions.length === 0) {
    embed.addFields({ name: 'Open positions', value: 'None' });
  } else {
    const lines = positions.slice(0, 15).map(
      (p) =>
        `**${p.coin}** ${p.side} ${p.size} @ ${p.entryPx === null ? 'n/a' : fmtPrice(p.entryPx)}, value ${fmtUsd(p.positionValue)}, uPnL ${fmtUsd(p.unrealizedPnl)} (${p.leverage})`,
    );
    if (positions.length > 15) lines.push(`...and ${positions.length - 15} more`);
    embed.addFields({ name: `Open positions (${positions.length})`, value: lines.join('\n').slice(0, 1024) });
  }
  return embed;
}

export function alertsEmbed(alerts: PriceAlert[]): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(COLOUR)
    .setTitle('Active Hyperliquid price alerts')
    .setDescription(
      alerts.map((a) => `\`${a.id}\` ${a.coin} ${a.direction} ${fmtPrice(a.targetPrice)}`).join('\n') ||
        'No active alerts in this channel.',
    )
    .setFooter(FOOTER);
}

export function triggeredEmbed(alert: TriggeredPriceAlert): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0xf2994a)
    .setTitle(`Alert ${alert.id}: ${alert.coin} ${alert.direction} ${fmtPrice(alert.targetPrice)}`)
    .setDescription(`Hyperliquid mid price is now ${fmtPrice(alert.observedPrice)}`)
    .setFooter(FOOTER)
    .setTimestamp(new Date(alert.triggeredAt));
}

export function exchangesEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(COLOUR)
    .setTitle('Supported exchanges')
    .setDescription(
      EXCHANGE_DESCRIPTORS.map((d) => `**${d.name}**: \`${d.sdk}\` (market format \`${d.marketFormat}\`)`).join('\n'),
    )
    .setFooter(FOOTER);
}

export function comparisonSummaryEmbed(summary: ComparisonSummary): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(COLOUR)
    .setTitle(`${summary.symbol} market summary`)
    .setFooter(FOOTER)
    .setTimestamp();

  if (summary.exchangeCount === 0 || summary.medianMid === null) {
    return embed.setDescription('No exchange quotes available.');
  }

  embed.setDescription(
    `${summary.exchangeCount} exchanges quoted${summary.errorCount > 0 ? `, ${summary.errorCount} unavailable` : ''}`,
  );

  embed.addFields(
    { name: 'Median mid', value: fmtPrice(summary.medianMid), inline: true },
    {
      name: 'Tightest spread',
      value: summary.tightestSpread
        ? `${exchangeName(summary.tightestSpread.exchange)} (${summary.tightestSpread.value.toFixed(2)} bps)`
        : 'n/a',
      inline: true,
    },
    {
      name: 'Fastest venue',
      value: summary.fastestExchange
        ? `${exchangeName(summary.fastestExchange.exchange)} (${summary.fastestExchange.value} ms)`
        : 'n/a',
      inline: true,
    },
    {
      name: 'Best bid / ask',
      value:
        summary.highestBid && summary.lowestAsk
          ? `Bid ${exchangeName(summary.highestBid.exchange)} ${fmtPrice(summary.highestBid.value)} / Ask ${exchangeName(summary.lowestAsk.exchange)} ${fmtPrice(summary.lowestAsk.value)}`
          : 'n/a',
      inline: false,
    },
    {
      name: 'Mid dispersion / Cross edge',
      value: `Dispersion ${summary.midDispersionBps === null ? 'n/a' : `${summary.midDispersionBps.toFixed(2)} bps`} | Cross edge ${summary.crossExchangeEdgeBps === null ? 'n/a' : `${summary.crossExchangeEdgeBps.toFixed(2)} bps`}`,
      inline: false,
    },
  );
  return embed;
}

export function orderBookSummaryEmbed(summary: OrderBookDepthSummary): EmbedBuilder {
  const imbalancePct = (summary.imbalanceRatio * 100).toFixed(1);
  return new EmbedBuilder()
    .setColor(COLOUR)
    .setTitle(`${exchangeName(summary.exchange)} ${summary.market} depth summary`)
    .setDescription(
      `Top ${summary.levelsUsed} levels: mid ${fmtPrice(summary.midPrice)}, spread ${summary.spreadBps.toFixed(2)} bps`,
    )
    .addFields(
      { name: 'Bid notional', value: fmtUsd(summary.bidNotionalUsd), inline: true },
      { name: 'Ask notional', value: fmtUsd(summary.askNotionalUsd), inline: true },
      { name: 'Imbalance', value: `${summary.imbalanceRatio >= 0 ? '+' : ''}${imbalancePct}%`, inline: true },
    )
    .setFooter(FOOTER)
    .setTimestamp();
}

export function walletRiskEmbed(summary: WalletRiskSummary): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(COLOUR)
    .setTitle(`Hyperliquid wallet risk (${summary.network})`)
    .setDescription(`\`${summary.address}\``)
    .addFields(
      { name: 'Account value', value: fmtUsd(summary.accountValue), inline: true },
      { name: 'Margin utilisation', value: `${summary.marginUtilisationPct.toFixed(2)}%`, inline: true },
      { name: 'Unrealised PnL', value: fmtUsd(summary.totalUnrealizedPnl), inline: true },
      { name: 'Gross notional', value: fmtUsd(summary.grossNotionalUsd), inline: true },
      { name: 'Net exposure', value: fmtUsd(summary.netExposureUsd), inline: true },
      {
        name: 'Positions (L / S)',
        value: `${summary.longCount} / ${summary.shortCount}${summary.largestPositionCoin ? ` (top ${summary.largestPositionCoin})` : ''}`,
        inline: true,
      },
      {
        name: 'Closest liquidation distance',
        value:
          summary.closestLiquidationDistancePct === null
            ? 'n/a'
            : `${summary.closestLiquidationDistancePct.toFixed(2)}%`,
        inline: false,
      },
    )
    .setFooter(FOOTER)
    .setTimestamp();
}
