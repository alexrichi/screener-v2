import { CBExchangeClient } from 'coinbase-api';
import { canonicalTimeframe, timeframeMs } from '../timeframe';
import { makeInstrument } from '../instrument';
import { RateLimiter, VenueRateLimitError } from '../rateLimit';
import { PollingBarsStream, type BarsStream, type KlineFetcher } from '../streams';
import type {
  Instrument,
  RateLimitPolicy,
  RequestPriority,
  VenueAdapter,
  VenueBar,
  VenueFetchOptions,
  VenueTicker,
} from '../types';

/** Coinbase Exchange public market data: 10 requests / second per IP. */
export const COINBASE_RATE_LIMIT: RateLimitPolicy = {
  maxConcurrent: 4,
  buckets: [
    { id: 'market', type: 'requests', limit: 8, windowMs: 1_000 },
    { id: 'candles', type: 'requests', limit: 8, windowMs: 1_000 },
  ],
};

const REQUEST_TIMEOUT_MS = 20_000;

const COINBASE_GRANULARITY: Record<string, number> = {
  '1': 60,
  '5': 300,
  '15': 900,
  '60': 3_600,
  '360': 21_600,
  D: 86_400,
};

function coinbaseGranularity(timeframe: string): number {
  const granularity = COINBASE_GRANULARITY[canonicalTimeframe(timeframe)];
  if (!granularity) throw new Error(`Unsupported timeframe: ${timeframe}`);
  return granularity;
}

function decimals(value: string | number | undefined): number {
  const text = String(value ?? '');
  const dot = text.indexOf('.');
  return dot >= 0 ? text.length - dot - 1 : 0;
}

function number(value: string | number | undefined): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** The siebly client throws `{ code, message, body, headers }` for HTTP errors. */
function errorStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'number' ? code : null;
}

function isRateLimit(error: unknown): boolean {
  if (error instanceof VenueRateLimitError) return true;
  if (errorStatus(error) === 429) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /rate limit|too many requests/i.test(message);
}

function retryAfterMs(error: unknown): number {
  const headers =
    typeof error === 'object' && error !== null
      ? (error as { headers?: Record<string, string> }).headers
      : undefined;
  const value = headers?.['retry-after'] ?? headers?.['Retry-After'];
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1_000 : 1_000;
}

interface CoinbaseProduct {
  id: string;
  base_currency: string;
  quote_currency: string;
  status: string;
  trading_disabled?: boolean;
  quote_increment?: string;
}

interface CoinbaseStats {
  stats_24hour?: {
    open?: string;
    last?: string;
    volume?: string;
  };
}

type CoinbaseCandle = [number, number, number, number, number, number];

export function coinbaseInstrument(row: CoinbaseProduct): Instrument {
  return makeInstrument({
    venue: 'coinbase',
    nativeId: row.id,
    base: row.base_currency,
    quote: row.quote_currency,
    kind: 'spot',
    display: row.id,
    velaSymbol: `COINBASE:${row.id}`,
    pricePrecision: decimals(row.quote_increment),
  });
}

export function coinbaseTicker(
  instrument: Instrument,
  stats: CoinbaseStats | undefined,
): VenueTicker {
  const day = stats?.stats_24hour;
  const last = number(day?.last);
  const open = number(day?.open);
  const baseVolume = number(day?.volume);
  return {
    instrument,
    last,
    change24h: last != null && open ? ((last - open) / open) * 100 : null,
    quoteVolume: last != null && baseVolume != null ? last * baseVolume : null,
    funding: null,
    nextFunding: null,
  };
}

/** Coinbase candles are `[time, low, high, open, close, volume]`. */
export function coinbaseBar(row: CoinbaseCandle, tfMs: number): VenueBar {
  const openTime = Number(row[0]) * 1_000;
  return {
    openTime,
    closeTime: openTime + tfMs - 1,
    open: Number(row[3]),
    high: Number(row[2]),
    low: Number(row[1]),
    close: Number(row[4]),
    volume: Number(row[5]),
  };
}

/** Coinbase spot products quoted in USD, USDC or USDT. */
export class CoinbaseVenueAdapter implements VenueAdapter {
  readonly id = 'coinbase';
  readonly label = 'Coinbase';
  readonly capabilities = {
    markets: ['spot'] as Array<'spot'>,
    stream: false,
    funding: false,
    trading: false,
  };
  readonly rateLimit = COINBASE_RATE_LIMIT;

  // Public endpoints only; no credentials. The SDK still signs private calls.
  private readonly client = new CBExchangeClient({}, { timeout: REQUEST_TIMEOUT_MS });
  private readonly limiter = new RateLimiter(COINBASE_RATE_LIMIT);
  private instrumentsPromise: Promise<Instrument[]> | null = null;

  // Coinbase has no candle socket; the same stream contract is polling.
  createStream(fetchLatest: KlineFetcher): BarsStream {
    return new PollingBarsStream(fetchLatest);
  }

  /** The SDK is the transport; the adapter's limiter stays the scheduler. */
  private async call<T>(
    bucket: string,
    fn: () => Promise<T>,
    signal?: AbortSignal,
    priority?: RequestPriority,
  ): Promise<T> {
    try {
      return await this.limiter.run({ bucket, cost: 1, signal, priority }, fn);
    } catch (error) {
      if (isRateLimit(error)) {
        const retryAfter = retryAfterMs(error);
        this.limiter.pauseFor(retryAfter);
        throw new VenueRateLimitError('Coinbase rate limit', {
          banned: false,
          retryAfterMs: retryAfter,
        });
      }
      throw error;
    }
  }

  async listInstruments(signal?: AbortSignal): Promise<Instrument[]> {
    if (!this.instrumentsPromise) {
      this.instrumentsPromise = this.call<CoinbaseProduct[]>(
        'market',
        () => this.client.getAllTradingPairs(),
        signal,
      )
        .then((rows) =>
          rows
            .filter(
              (row) =>
                row.status === 'online' &&
                !row.trading_disabled &&
                ['USD', 'USDC', 'USDT'].includes(row.quote_currency),
            )
            .map(coinbaseInstrument),
        )
        .catch((error) => {
          this.instrumentsPromise = null;
          throw error;
        });
    }
    return this.instrumentsPromise;
  }

  async fetchTickers(signal?: AbortSignal): Promise<VenueTicker[]> {
    // One bulk call for every product; per-product stats would be hundreds of
    // requests per poll and would starve the 8 req/s Coinbase budget.
    const [instruments, stats] = await Promise.all([
      this.listInstruments(signal),
      this.call<Record<string, CoinbaseStats>>(
        'market',
        () => this.client.get('/products/stats'),
        signal,
      ),
    ]);
    return instruments.map((instrument) =>
      coinbaseTicker(instrument, stats[instrument.nativeId]),
    );
  }

  async fetchBars(
    instrument: Instrument,
    timeframe: string,
    bars: number,
    signal?: AbortSignal,
    opts: VenueFetchOptions = {},
  ): Promise<VenueBar[]> {
    const granularity = coinbaseGranularity(timeframe);
    const tfMs = timeframeMs(timeframe);
    const wanted = Math.max(1, Math.min(100_000, Math.floor(bars)));
    const confirmedOnly = opts.includeForming !== true;
    const now = Date.now();
    const pages: VenueBar[][] = [];
    let remaining = wanted;
    let end = opts.to ?? now;

    while (remaining > 0) {
      const limit = Math.min(300, remaining);
      const start = Math.max(opts.from ?? 0, end - limit * tfMs);
      const rows = await this.call<CoinbaseCandle[]>(
        'candles',
        () =>
          this.client.getProductCandles({
            product_id: instrument.nativeId,
            granularity,
            start: new Date(start).toISOString(),
            end: new Date(end).toISOString(),
          }),
        signal,
        opts.priority,
      );
      if (!Array.isArray(rows) || rows.length === 0) break;
      const mapped = rows
        .map((row) => coinbaseBar(row, tfMs))
        .filter(
          (bar) =>
            (!confirmedOnly || bar.closeTime <= now) &&
            (opts.from == null || bar.openTime >= opts.from) &&
            (opts.to == null || bar.openTime <= opts.to),
        )
        .sort((a, b) => a.openTime - b.openTime);
      if (mapped.length === 0) break;
      pages.push(mapped);
      remaining -= mapped.length;
      const oldest = mapped[0]!.openTime;
      if (opts.from != null && oldest <= opts.from) break;
      if (oldest >= end) break;
      end = oldest - 1;
      if (rows.length < limit) break;
    }
    return pages.reverse().flat().slice(-wanted);
  }
}
