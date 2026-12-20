# crypto-discord-bot

A TypeScript Discord bot (discord.js v14) for live Hyperliquid perpetuals, funding rates, L2 order book depth, public wallet positions, WebSocket price alerts, and price comparison across 10 crypto exchanges.

All market data comes through the open-source [Siebly](https://siebly.io) exchange SDKs, so there are no hand-written REST calls, signing helpers, or hardcoded endpoints in this repo. Every command is read-only and needs no exchange API keys.

## Commands

| Command | What it does |
| --- | --- |
| `/price <symbol>` | Live mid price, spread and latency for one asset across all 10 exchanges, plus the cross-exchange gap |
| `/funding [coins]` | Hyperliquid perpetual funding (hourly and annualised), mark and oracle prices, open interest, 24h volume |
| `/orderbook <coin> [levels]` | Hyperliquid L2 order book depth, mid price and spread in bps |
| `/positions <address>` | Public Hyperliquid clearinghouse state for any 0x address: account value, margin used, open positions and unrealised PnL |
| `/alert <coin> <above\|below> <price>` | Live price alert driven by the Hyperliquid `allMids` WebSocket stream, posted into the channel when it triggers |
| `/alerts`, `/unalert <id>` | List or remove alerts for the current channel |
| `/exchanges` | Supported exchanges and their SDK packages |

## Supported exchanges

| Exchange | Market format | npm package | Source |
| --- | --- | --- | --- |
| Hyperliquid | `BTC` perp | `@siebly/hyperliquid-api` | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| Binance | `BTCUSDT` | `binance` | [sieblyio/binance](https://github.com/sieblyio/binance) |
| Bybit | `BTCUSDT` | `bybit-api` | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| OKX | `BTC-USDT` | `okx-api` | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |
| Bitget | `BTCUSDT` | `bitget-api` | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |
| KuCoin | `BTC-USDT` | `kucoin-api` | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| Gate.io | `BTC_USDT` | `gateio-api` | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| Coinbase | `BTC-USD` | `coinbase-api` | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| Kraken | `XBTUSD` | `@siebly/kraken-api` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| HTX | `btcusdt` | `@siebly/htx-api` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |

## Quick start

Requires Node.js 20+.

```bash
git clone https://github.com/harbourlark/crypto-discord-bot.git
cd crypto-discord-bot
npm install
npm run build
```

Run the live mainnet smoke test. It needs no Discord token and no exchange API keys: it validates the slash command definitions, runs `/price BTC` across all 10 exchanges, `/funding`, `/orderbook ETH` and `/positions`, checks every embed against Discord limits, then connects briefly to the Hyperliquid WebSocket to confirm an alert triggers on a live tick.

```bash
npm run smoke
```

## Running the bot

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications), add a bot, and invite it with the `bot` and `applications.commands` scopes.
2. Copy `.env.example` to `.env` and fill in `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`. Set `DISCORD_GUILD_ID` while developing so commands update instantly in one server; leave it empty to register globally.
3. Register the slash commands, then start the bot:

```bash
node --env-file=.env dist/deploy-commands.js
node --env-file=.env dist/index.js
```

Or with exported variables: `npm run deploy-commands` and `npm start`. The bot only needs the `Guilds` intent. On `SIGINT` or `SIGTERM` it closes the Hyperliquid WebSocket and the Discord client cleanly.

## Project layout

- `src/commands.ts`: `SlashCommandBuilder` definitions and the interaction handler
- `src/embeds.ts`: `EmbedBuilder` responses
- `src/exchanges.ts`: 10-exchange order book and ticker comparison using the Siebly SDK clients
- `src/hyperliquid.ts`: funding, wallet state and the `allMids` WebSocket alert watcher via `@siebly/hyperliquid-api`
- `src/deploy-commands.ts`: guild or global registration with discord.js `REST` and `Routes`
- `src/index.ts`: bot entrypoint
- `src/smoke.ts`: live mainnet smoke test

Alerts are kept in memory, so they reset when the bot restarts. Swap the `Map` in `HyperliquidAlertWatcher` for a database if you need persistence.

## Security notes

This bot is read-only and never asks for exchange API keys or private keys. If you extend it with authenticated account or order commands:

- Lock every exchange API key to a strict IP whitelist.
- Grant only the minimum permissions needed for the commands you add (read-only where possible, never withdrawals).
- On Hyperliquid, use a dedicated API (agent) wallet rather than your main wallet key.
- Keep keys in environment variables or a secret manager, never in the repo or in Discord messages.

## Documentation

- Hyperliquid TypeScript SDK guide: [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/)
- Docs for all the exchange SDKs: [docs.siebly.com](https://docs.siebly.com/)
- More about the SDKs and the team behind them: [siebly.com](https://siebly.com)
- discord.js guide: [discordjs.guide](https://discordjs.guide/)

## License

MIT
