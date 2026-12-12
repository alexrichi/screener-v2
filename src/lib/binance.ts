import { MainClient, USDMClient, type KlineInterval } from 'binance';
import { VenueRateLimitError } from '../venues/rateLimit';
import { binanceInterval, isTradablePerp } from './symbols';

const REQUEST_TIMEOUT_MS = 20_000;

interface BinanceExchangeSymbol {
  symbol: string;
  status: string;
  contractType?: string;
  baseAsset: string;
  quoteAsset: string;
  pricePrecision?: number;
  tickSize?: string;
  isSpotTradingAllowed?: boolean;
  filters?: { filterType?: string; tickSize?: string }[];
}

interface BinanceExchangeInfo {
  symbols: BinanceExchangeSymbol[];
}

interface BinanceTicker24h {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  quoteVolume: string;
}

interface BinancePremiumIndex {
  symbol: string;
  lastFundingRate?: string;
  nextFundingTime?: string;
}

export interface PineBar {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
}

interface SymbolMeta {
  symbol: string;
  base: string;
  quote: string;
  kind: 'spot' | 'perp';
  pricePrecision: number;
  /** Actual price step from PRICE_FILTER.tickSize, e.g. 0.1 for BTCUSDT.P. */
  tickSize?: number;
}

/** USDⓈ-M and spot are separate services with their own IP weight budgets. */
export type BinanceMarketKind = 'spot' | 'perp';

const clients = {
  spot: new MainClient({}, { timeout: REQUEST_TIMEOUT_MS }),
  perp: new USDMClient({}, { timeout: REQUEST_TIMEOUT_MS }),
};

let metaCache: Record<BinanceMarketKind, { at: number; rows: SymbolMeta[] } | null> = {
  spot: null,
  perp: null,
};
const META_TTL_MS = 10 * 60_000;

/**
 * Binance reports the IP's used weight per minute on each API. Keep the highest
 * value seen this minute per market: spot and USDⓈ-M do not share a budget.
 */
const usedWeight: Record<BinanceMarketKind, { minute: number; value: number }> = {
  spot: { minute: -1, value: 0 },
  perp: { minute: -1, value: 0 },
};

export function binanceUsedWeight(kind: BinanceMarketKind): number {
  const entry = usedWeight[kind];
  const minute = Math.floor(Date.now() / 60_000);
  return entry.minute === minute ? entry.value : 0;
}

/** The SDK caches `x-mbx-used-weight-1m` for the last valid header it saw. */
function noteUsedWeight(kind: BinanceMarketKind): void {
  const states = clients[kind].getRateLimitStates();
  const header = Number(states['x-mbx-used-weight-1m']);
  if (!Number.isFinite(header) || header <= 0) return;
  const minute = Math.floor(Date.now() / 60_000);
  const entry = usedWeight[kind];
  if (minute !== entry.minute) {
    entry.minute = minute;
    entry.value = 0;
  }
  entry.value = Math.max(entry.value, header);
}

function isRateLimit(error: unknown): boolean {
  if (error instanceof VenueRateLimitError) return true;
  const code = (error as { code?: unknown }).code;
  const message = (error as { message?: unknown }).message;
  const text = typeof message === 'string' ? message : '';
  return code === -1003 || /too many requests|way too many|banned/i.test(text);
}

function retryAfterMs(error: unknown): number {
  const headers = (error as { headers?: Record<string, string> }).headers;
  const value = Number(headers?.['retry-after'] ?? headers?.['Retry-After']);
  return Number.isFinite(value) && value > 0 ? value * 1_000 : 0;
}

/** Map the SDK's exchange errors to the app's rate-limit error contract. */
function rethrow(error: unknown): never {
  if (isRateLimit(error)) {
    const banned = /banned/i.test(String((error as { message?: unknown }).message ?? ''));
    const retryAfter = retryAfterMs(error) || (banned ? 120_000 : 60_000);
    throw new VenueRateLimitError('Binance rate limit', { banned, retryAfterMs: retryAfter });
  }
  throw error;
}

async function call<T>(
  kind: BinanceMarketKind,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    rethrow(error);
  } finally {
    noteUsedWeight(kind);
  }
}

function decimalsFromTickSize(tickSize: string | undefined): number {
  if (!tickSize || tickSize === '0') return 8;
  const text = String(tickSize).replace(/0+$/, '').replace(/\.$/, '');
  const dot = text.indexOf('.');
  if (dot < 0) return 0;
  return Math.min(8, text.length - dot - 1);
}

/** Numeric tick size from the venue's string, or undefined when absent/invalid. */
function numberFromTickSize(tickSize: string | undefined): number | undefined {
  if (!tickSize) return undefined;
  const value = Number(tickSize);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function fetchSymbolMeta(
  kind: BinanceMarketKind,
  signal?: AbortSignal,
): Promise<SymbolMeta[]> {
  const cached = metaCache[kind];
  if (cached && Date.now() - cached.at < META_TTL_MS) return cached.rows;
  const info = (await call(kind, () =>
    kind === 'spot'
      ? (clients.spot.getExchangeInfo() as unknown as Promise<BinanceExchangeInfo>)
      : (clients.perp.getExchangeInfo() as unknown as Promise<BinanceExchangeInfo>),
  )) as unknown as BinanceExchangeInfo;
  const rows: SymbolMeta[] = [];
  if (kind === 'perp') {
    for (const s of info.symbols) {
      if (!isTradablePerp(s)) continue;
      rows.push({
        symbol: s.symbol,
        base: s.baseAsset,
        quote: s.quoteAsset,
        kind: 'perp',
        pricePrecision:
          typeof s.pricePrecision === 'number'
            ? Math.max(0, Math.min(8, s.pricePrecision))
            : decimalsFromTickSize(s.tickSize),
        tickSize: numberFromTickSize(
          s.tickSize ?? s.filters?.find((f) => f.filterType === 'PRICE_FILTER')?.tickSize,
        ),
      });
    }
  } else {
    for (const s of info.symbols) {
      if (
        s.status !== 'TRADING' ||
        s.quoteAsset !== 'USDT' ||
        s.isSpotTradingAllowed === false
      ) {
        continue;
      }
      const tick = s.filters?.find((f) => f.filterType === 'PRICE_FILTER')?.tickSize;
      rows.push({
        symbol: s.symbol,
        base: s.baseAsset,
        quote: s.quoteAsset,
        kind: 'spot',
        pricePrecision: decimalsFromTickSize(tick),
        tickSize: numberFromTickSize(tick),
      });
    }
  }
  metaCache[kind] = { at: Date.now(), rows };
  return rows;
}

/** Raw Binance ticker row used by the adapter; the browser table never sees it. */
export interface BinanceMarketRow {
  symbol: string;
  base: string;
  quote: string;
  kind: 'spot' | 'perp';
  price: number | null;
  change24h: number | null;
  quoteVolume: number | null;
  funding: number | null;
  nextFunding: number | null;
  pricePrecision: number;
  tickSize?: number;
}

export async function fetchUniverse(
  kind: BinanceMarketKind,
  signal?: AbortSignal,
): Promise<BinanceMarketRow[]> {
  const tickerByKey = new Map<string, BinanceTicker24h>();
  const fundingBySymbol = new Map<string, BinancePremiumIndex>();
  const meta = await fetchSymbolMeta(kind, signal);
  if (kind === 'perp') {
    const [futuresTickers, premium] = (await Promise.all([
      call('perp', () => clients.perp.get24hrChangeStatistics()),
      call('perp', () => clients.perp.getMarkPrice()),
    ])) as unknown as [BinanceTicker24h[], BinancePremiumIndex[]];
    for (const ticker of futuresTickers) tickerByKey.set(`perp:${ticker.symbol}`, ticker);
    for (const entry of premium) fundingBySymbol.set(entry.symbol, entry);
  } else {
    const spotTickers = (await call('spot', () =>
      clients.spot.get24hrChangeStatistics(),
    )) as unknown as BinanceTicker24h[];
    for (const ticker of spotTickers) tickerByKey.set(`spot:${ticker.symbol}`, ticker);
  }

  const rows: BinanceMarketRow[] = meta.map((m) => {
    const ticker = tickerByKey.get(`${m.kind}:${m.symbol}`);
    const funding = m.kind === 'perp' ? fundingBySymbol.get(m.symbol) : undefined;
    const price = numberOrNull(ticker?.lastPrice);
    const quoteVolume = numberOrNull(ticker?.quoteVolume);
    const nextFunding = numberOrNull(funding?.nextFundingTime);
    return {
      symbol: m.symbol,
      base: m.base,
      quote: m.quote,
      kind: m.kind,
      price: price && price > 0 ? price : null,
      change24h: numberOrNull(ticker?.priceChangePercent),
      quoteVolume: quoteVolume && quoteVolume > 0 ? quoteVolume : null,
      funding: numberOrNull(funding?.lastFundingRate),
      nextFunding: nextFunding && nextFunding > 0 ? nextFunding : null,
      pricePrecision: m.pricePrecision,
      tickSize: m.tickSize,
    };
  });

  rows.sort((a, b) => (b.quoteVolume ?? -1) - (a.quoteVolume ?? -1));
  return rows;
}

export interface KlineOptions {
  /** Keep the in-progress candle (charts); the scanner never does. */
  includeForming?: boolean;
  /** Start of the window (epoch ms). Binance `startTime`. */
  from?: number;
  /** End of the window (epoch ms). Binance `endTime`. */
  to?: number;
  /** Spot and USDⓈ-M use different endpoints and page caps. */
  kind?: 'spot' | 'perp';
}

/**
 * Returns up to `bars` candles ending at `opts.to` (default: now). Binance
 * includes the forming candle as the last row, so by default one extra row is
 * requested and any row whose close time is still in the future is dropped.
 * Charts pass `includeForming` to keep it; the scanner never does. Requests are
 * capped at Binance's page size; callers paginate for deeper history.
 */
export async function fetchKlines(
  symbol: string,
  timeframe: string,
  bars: number,
  signal?: AbortSignal,
  opts: KlineOptions = {},
): Promise<PineBar[]> {
  const interval = binanceInterval(timeframe) as KlineInterval;
  const kind = opts.kind ?? 'perp';
  const maxPage = kind === 'spot' ? 1000 : 1500;
  const limit = Math.min(maxPage, Math.max(2, bars + (opts.includeForming ? 0 : 1)));
  const raw = (await call(kind, () =>
    kind === 'spot'
      ? clients.spot.getKlines({
          symbol,
          interval,
          limit,
          ...(opts.from != null ? { startTime: Math.floor(opts.from) } : {}),
          ...(opts.to != null ? { endTime: Math.floor(opts.to) } : {}),
        })
      : clients.perp.getKlines({
          symbol,
          interval,
          limit,
          ...(opts.from != null ? { startTime: Math.floor(opts.from) } : {}),
          ...(opts.to != null ? { endTime: Math.floor(opts.to) } : {}),
        }),
  )) as unknown as Array<Array<string | number>>;
  const now = Date.now();
  const parsed = raw
    .map((row) => ({
      openTime: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
      closeTime: Number(row[6]),
    }))
    .filter(
      (bar) =>
        Number.isFinite(bar.openTime) &&
        Number.isFinite(bar.close) &&
        Number.isFinite(bar.closeTime) &&
        (opts.includeForming || bar.closeTime <= now),
    )
    .sort((a, b) => a.openTime - b.openTime);
  return parsed.slice(-bars);
}
