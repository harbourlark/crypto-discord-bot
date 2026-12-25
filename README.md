# crypto-discord-bot

[![npm version](https://img.shields.io/npm/v/crypto-discord-bot.svg)](https://www.npmjs.com/package/crypto-discord-bot)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org/)
[![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2.svg)](https://discord.js.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

A read-only TypeScript **discord.js v14** slash-command bot and reusable library for live **Hyperliquid** perpetuals, funding rates, L2 order books, wallet positions, WebSocket price alerts, and **10-exchange spot/perp price comparison**. Every exchange request goes through typed [Siebly](https://siebly.io) exchange SDKs ([docs.siebly.com](https://docs.siebly.com/) / [siebly.com](https://siebly.com)) with zero hardcoded exchange URLs or raw `fetch` calls.

## Architecture

```text
Discord Guild (/price, /funding, /orderbook, /positions, /alert, /alerts, /unalert, /exchanges)
        |
        v
  discord.js v14 (src/index.ts -> src/commands.ts -> src/embeds.ts)
        |
        +---> src/exchanges.ts ---> src/clients.ts (lazy cached Siebly REST clients)
        |                                 |
        |                                 +--> Hyperliquid, Binance, Bybit, OKX, Bitget,
        |                                      KuCoin, Gate.io, Coinbase, Kraken, HTX
        |
        +---> src/hyperliquid.ts ---> @siebly/hyperliquid-api
                    |
                    +--> REST (funding, perp account summary, open orders)
                    +--> WebSocket allMids (one-shot channel price alerts)
```

## Slash commands

| Command | Description |
| --- | --- |
| `/price <symbol>` | Compare live best bid, ask, mid price, spread (bps), and latency across all 10 exchanges |
| `/funding [coins] [limit]` | Live Hyperliquid perpetual 1h funding rates, annualised APR, mark price, open interest, and 24h volume |
| `/orderbook <coin> [levels]` | Live Hyperliquid L2 order book snapshot (1 to 100 levels) with spread calculation |
| `/positions <address>` | Read-only Hyperliquid perpetual account overview (equity, margin used, withdrawable, open positions) |
| `/alert <coin> <above\|below> <price>` | Register a one-shot Hyperliquid WebSocket `allMids` price alert in the current channel |
| `/alerts` | List active price alerts in the current channel |
| `/unalert <id>` | Remove an active alert by ID (auto-closes the WebSocket when no alerts remain) |
| `/exchanges` | Show all 10 supported exchanges and their Siebly TypeScript SDK packages |

## Quick start

### 1. Install and verify without Discord credentials

Run the live mainnet smoke test immediately with zero Discord tokens or exchange API keys:

```bash
npm install
npm run typecheck
npm run smoke
```

`npm run smoke` verifies slash command builders, embed limits, lazy client caching, input validation, CLI flags, live 10-exchange BTC price comparison, Hyperliquid funding, L2 order book, read-only wallet positions, and a live Hyperliquid `allMids` WebSocket alert with clean teardown.

### 2. Configure and run the Discord bot

Copy `.env.example` to `.env` and add your Discord application credentials:

```env
DISCORD_TOKEN=your_bot_token
DISCORD_CLIENT_ID=your_application_id
# Optional: register commands instantly in one server while developing
DISCORD_GUILD_ID=
```

Register slash commands and start the bot:

```bash
npm run build
node --env-file=.env dist/deploy-commands.js
node --env-file=.env dist/index.js
```

CLI flags:

- `--testnet` uses Hyperliquid testnet for `/funding`, `/positions`, and `/alert`.
- `--help` / `-h` prints usage.
- `--version` / `-v` prints the package version.

The bot requires only the `Guilds` intent. On `SIGINT` or `SIGTERM`, it closes the Hyperliquid WebSocket watcher and destroys the Discord client cleanly.

## Library usage

`crypto-discord-bot` can also be imported as a TypeScript module without launching the CLI:

```ts
import {
  compareTickers,
  fetchHyperliquidFunding,
  fetchExchangeOrderBook,
  startDiscordBot,
} from 'crypto-discord-bot';

const btc = await compareTickers('BTC');
const funding = await fetchHyperliquidFunding(['BTC', 'ETH', 'SOL']);
const book = await fetchExchangeOrderBook('hyperliquid', 'ETH', 10);

console.log(btc.tickers.length, funding.length, book.bids[0]);
```

## Supported exchanges and Siebly SDKs (all 10 active SDKs)

| Exchange | Market format | Siebly TypeScript SDK | GitHub Repository |
| --- | --- | --- | --- |
| Hyperliquid | `BTC-PERP` | `@siebly/hyperliquid-api` | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| Binance | `BTCUSDT` | `binance` | [sieblyio/binance](https://github.com/sieblyio/binance) |
| Bybit | `BTCUSDT` | `bybit-api` | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| OKX | `BTC-USDT` | `okx-api` | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |
| Bitget | `BTCUSDT` | `bitget-api` | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |
| KuCoin | `BTC-USDT` | `kucoin-api` | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| Gate.io | `BTC_USDT` | `gateio-api` | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| Coinbase | `BTC-USD` | `coinbase-api` | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| Kraken | `XBTUSD` | `@siebly/kraken-api` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| HTX | `btcusdt` | `@siebly/htx-api` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |

## Zero-network analytics subpath

Import pure, zero-network analytics helpers from `crypto-discord-bot/analytics` (or the package root) alongside Discord `EmbedBuilder` summary formatters:

```ts
import {
  summariseComparison,
  summariseOrderBookDepth,
  summariseFundingRows,
  evaluatePriceAlert,
  summariseWalletRisk,
} from 'crypto-discord-bot/analytics';
import {
  compareTickers,
  comparisonSummaryEmbed,
} from 'crypto-discord-bot';

const comparison = await compareTickers('BTC');
const summary = summariseComparison(comparison);
const embed = comparisonSummaryEmbed(summary);
```

Run the deterministic unit test suite locally without network access:

```bash
npm test
```

## Project layout

- `src/analytics.ts`: pure zero-network market comparison, order book depth, funding, alert, and wallet risk analytics (`crypto-discord-bot/analytics`)
- `src/clients.ts`: lazy per-exchange public Siebly REST client cache (mainnet/testnet isolated)
- `src/validation.ts`: symbol, numeric range, timeout, and exchange list validation/deduplication
- `src/exchanges.ts`: 10-exchange order book and ticker comparison using cached Siebly SDK clients
- `src/hyperliquid.ts`: funding, read-only wallet overview, and `allMids` WebSocket alert watcher via `@siebly/hyperliquid-api`
- `src/commands.ts`: `SlashCommandBuilder` definitions and interaction router
- `src/embeds.ts`: Discord `EmbedBuilder` formatters
- `src/deploy-commands.ts`: guild or global slash-command registration
- `src/index.ts`: library exports and guarded CLI entrypoint
- `src/smoke.ts`: end-to-end mainnet, analytics, and validation smoke test
- `tests/analytics.test.mjs`: deterministic `node:test` unit suite for analytics helpers and summary embeds

Alerts are stored in memory, so they reset on restart. Swap the `Map` inside `HyperliquidAlertWatcher` for SQLite, Postgres, or Redis if you need persistence.

## Security notes

This bot is read-only and never requests exchange API keys or private keys. If you extend it with authenticated account or trading commands:

- Lock every exchange API key to a strict IP whitelist.
- Grant only the minimum permissions required for the commands you add (read-only wherever possible, never withdrawals).
- On Hyperliquid, use a dedicated API (agent) wallet rather than your main wallet key.
- Keep secrets in environment variables or a secret manager, never in git or Discord messages.

See [SECURITY.md](./SECURITY.md) for reporting security issues.

## Troubleshooting

- **Slash commands do not appear immediately**: global Discord command registration can take up to an hour to propagate. Set `DISCORD_GUILD_ID` during development for instant guild-level updates.
- **One exchange times out in `/price`**: `compareTickers` uses `Promise.allSettled` with a per-exchange timeout (default 10,000 ms), so the other exchanges still return cleanly and any timed-out venue is listed in `errors`.
- **WebSocket alerts do not fire**: confirm the coin exists on Hyperliquid perpetuals (for example `BTC`, `ETH`, `SOL`, `HYPE`) and verify whether `--testnet` was enabled.

## Related projects and documentation

- Hyperliquid TypeScript SDK guide: [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/)
- Docs for all 10 exchange SDKs: [docs.siebly.com](https://docs.siebly.com/)
- Siebly ecosystem: [siebly.io](https://siebly.io) and [siebly.com](https://siebly.com)
- Related flagship repos: [hyperliquid-api-mcp](https://github.com/harbourlark/hyperliquid-api-mcp), [crypto-exchange-mcp-server](https://github.com/harbourlark/crypto-exchange-mcp-server), [crypto-telegram-bot](https://github.com/harbourlark/crypto-telegram-bot), [tradingview-crypto-webhook](https://github.com/harbourlark/tradingview-crypto-webhook), [hyperliquid-cli](https://github.com/harbourlark/hyperliquid-cli)
- discord.js documentation: [discordjs.guide](https://discordjs.guide/)

## License

MIT
