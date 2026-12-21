# Security Policy

## Scope

`crypto-discord-bot` is read-only by default and connects only to public exchange market data endpoints and read-only Hyperliquid wallet queries.

## API Key and Wallet Guidance

If you fork or extend this bot with authenticated commands:

- Apply strict IP whitelists to every exchange API key.
- Grant only the minimum permissions required for your commands (never enable withdrawal permissions).
- On Hyperliquid, use a dedicated API (agent) wallet instead of your main wallet private key.
- Store `DISCORD_TOKEN` and any future credentials in environment variables or a secret manager, never in source control or chat logs.

## Reporting a Vulnerability

Please open a private security advisory on GitHub or report the issue via [GitHub Issues](https://github.com/harbourlark/crypto-discord-bot/issues) without including live credentials or sensitive user data.
