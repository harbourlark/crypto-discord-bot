import { ALL_EXCHANGES, type ExchangeId } from './types.js';

const SYMBOL_RE = /^[A-Z0-9]{1,20}$/;

/**
 * Normalises and validates a base ticker symbol (e.g. "btc", "BTC-USDT", "ETH-PERP" -> "BTC", "ETH").
 */
export function validateSymbol(raw: string): string {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new Error('Symbol is required');
  }
  const base = raw
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, '');
  if (!SYMBOL_RE.test(base)) {
    throw new Error(`Invalid symbol "${raw}": expected 1 to 20 alphanumeric characters`);
  }
  return base;
}

/**
 * Validates an integer order book depth or row limit within [min, max].
 */
export function validateRange(value: number, name: string, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

/**
 * Validates a positive finite number (such as an alert target price or timeout).
 */
export function validatePositiveNumber(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return value;
}

/**
 * Validates and deduplicates a list of exchange IDs while preserving order.
 */
export function dedupeExchanges(exchanges: readonly ExchangeId[]): ExchangeId[] {
  if (exchanges.length === 0) {
    throw new Error('At least one exchange is required');
  }
  const allowed = new Set<string>(ALL_EXCHANGES);
  const seen = new Set<ExchangeId>();
  const out: ExchangeId[] = [];
  for (const exchange of exchanges) {
    if (!allowed.has(exchange)) {
      throw new Error(`Unsupported exchange: ${String(exchange)}`);
    }
    if (!seen.has(exchange)) {
      seen.add(exchange);
      out.push(exchange);
    }
  }
  return out;
}

/**
 * Normalises and deduplicates an optional list of coin symbols.
 */
export function normalizeCoins(coins?: readonly string[]): string[] | undefined {
  if (!coins || coins.length === 0) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const coin of coins) {
    const cleaned = validateSymbol(coin);
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}
