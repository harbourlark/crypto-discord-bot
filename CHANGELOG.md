# Changelog

## 0.2.0 - 2026-12-22

- Added pure zero-network `crypto-discord-bot/analytics` subpath (`summariseComparison`, `summariseOrderBookDepth`, `summariseFundingRows`, `evaluatePriceAlert`, `summariseWalletRisk`), re-exported from the package root.
- Added 3 Discord `EmbedBuilder` summary formatters in `src/embeds.ts` (`comparisonSummaryEmbed`, `orderBookSummaryEmbed`, `walletRiskEmbed`).
- Added deterministic `node:test` unit suite (`tests/analytics.test.mjs`) wired into `npm test`, `prepublishOnly`, and Node 20/22 GitHub Actions CI.
- Extended `src/smoke.ts` with live analytics and summary embed verification across all 10 active Siebly SDKs.

## 0.1.1 - 2026-12-21

- Added `src/clients.ts` lazy per-exchange public Siebly REST client cache (`getPublicClient`, `getHyperliquidClient`, `clearClientCache`, `publicClientCacheSize`) with isolated mainnet/testnet Hyperliquid instances.
- Added `src/validation.ts` (`validateSymbol`, `validateRange`, `validatePositiveNumber`, `dedupeExchanges`, `normalizeCoins`) wired across exchange and Hyperliquid helpers.
- Refactored `src/index.ts` to export the library surface cleanly with a `realpathSync`-guarded CLI entrypoint supporting `--testnet`, `--help`, `--version`, and exit code 2 on unknown arguments.
- Expanded `src/smoke.ts` with client cache, validation, deduplication, CLI flag, and WebSocket teardown checks alongside all 10 live mainnet exchanges.
- Updated `package.json` exports, `files`, `prepublishOnly`, and metadata; expanded `README.md` and added `SECURITY.md`, `CONTRIBUTING.md`, and `CHANGELOG.md`.

## 0.1.0 - 2026-12-20

- Initial release with 8 discord.js v14 slash commands, live Hyperliquid funding/orderbook/wallet/WebSocket alerts, and 10-exchange price comparison via Siebly SDKs.
