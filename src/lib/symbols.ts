import { canonicalTimeframe } from './timeframe';

/**
 * Browser-safe ticker helpers. The venue transport lives in `lib/binance.ts`
 * (Node-only); UI code must only import this module.
 */
export function chartSymbol(symbol: string): string {
  // A provider-prefixed ticker is authoritative; a bare ticker means the perp.
  // Old stored symbols are converted by the startup migrator, not at read time.
  if (symbol.includes(':')) return symbol;
  return symbol.endsWith('.P') ? symbol : `${symbol}.P`;
}

export function spotSymbol(symbol: string): string {
  if (symbol.includes(':')) return symbol;
  return symbol.endsWith('.P') ? symbol.slice(0, -2) : symbol;
}

export function baseFromSymbol(symbol: string): string {
  const at = symbol.indexOf(':');
  const ticker = at >= 0 ? symbol.slice(at + 1) : symbol;
  return spotSymbol(ticker).replace(/(USDT|USDC|BUSD|FDUSD)$/i, '');
}

/** Short tab label: `BTC` for `BTCUSDT`, `binance:BTCUSDT.P`, and `okx:BTC-USDT-SWAP`. */
export function symbolLabel(symbol: string): string {
  const at = symbol.indexOf(':');
  if (at >= 0) {
    const native = symbol.slice(at + 1);
    const dash = native.indexOf('-');
    if (dash > 0) return native.slice(0, dash);
    return baseFromSymbol(native);
  }
  return baseFromSymbol(symbol);
}

export function binanceInterval(timeframe: string): string {
  const map: Record<string, string> = {
    '1': '1m',
    '3': '3m',
    '5': '5m',
    '15': '15m',
    '30': '30m',
    '60': '1h',
    '120': '2h',
    '240': '4h',
    '360': '6h',
    '480': '8h',
    '720': '12h',
    D: '1d',
    W: '1w',
    M: '1M',
  };
  const interval = map[canonicalTimeframe(timeframe)];
  if (!interval) throw new Error(`Unsupported timeframe: ${timeframe}`);
  return interval;
}

/** A USDⓈ-M perpetual, including Binance's TradFi (equity and commodity) perps. */
export function isTradablePerp(row: {
  contractType?: string;
  quoteAsset: string;
  status: string;
}): boolean {
  return (
    (row.contractType === 'PERPETUAL' || row.contractType === 'TRADIFI_PERPETUAL') &&
    row.quoteAsset === 'USDT' &&
    row.status === 'TRADING'
  );
}
