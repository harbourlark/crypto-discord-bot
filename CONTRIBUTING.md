# Contributing

Contributions, bug reports, and feature ideas are welcome.

## Development workflow

1. Install dependencies:
   ```bash
   npm install
   ```
2. Typecheck, build, and run the live mainnet smoke test (no Discord token or exchange API keys required):
   ```bash
   npm run typecheck
   npm run build
   npm run smoke
   ```
3. Keep exchange integrations on the typed Siebly SDKs rather than hardcoding exchange REST or WebSocket URLs.
4. Keep code idiomatic, strict TypeScript with clean error handling and zero unused dependencies.
