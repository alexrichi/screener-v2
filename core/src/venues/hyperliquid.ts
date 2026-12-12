import { RestClient } from '@siebly/hyperliquid-api';
import { canonicalTimeframe, timeframeMs } from '../timeframe';
import { makeInstrument } from '../instrument';
import { RateLimiter, VenueRateLimitError } from '../rateLimit';
import {
  VenueKlineStream,
  type BarsStream,
  type KlineFetcher,
  type WsSpec,
} from '../streams';
import type {
  Instrument,
  RateLimitPolicy,
  RequestPriority,
  VenueAdapter,
  VenueBar,
  VenueFetchOptions,
  VenueTicker,
} from '../types';

const REQUEST_TIMEOUT_MS = 20_000;

/** Hyperliquid info endpoint: 1200 request weight / minute per IP. */
export const HYPERLIQUID_RATE_LIMIT: RateLimitPolicy = {
  maxConcurrent: 4,
  buckets: [{ id: 'weight', type: 'weight', limit: 1_200, windowMs: 60_000 }],
};

type HlInfoType = 'meta' | 'metaAndAssetCtxs' | 'candleSnapshot';

/**
 * Official Hyperliquid info weights: base 20 for the endpoints this adapter
 * uses, plus one extra unit per 60 candles returned by candleSnapshot.
 */
export function hyperliquidWeight(type: HlInfoType, returnedItems = 0): number {
  return 20 + (type === 'candleSnapshot' ? Math.floor(returnedItems / 60) : 0);
}

const HL_INTERVALS: Record<string, string> = {
  '1': '1m',
  '3': '3m',
  '5': '5m',
  '15': '15m',
  '30': '30m',
  '60': '1h',
  '120': '2h',
  '240': '4h',
  '480': '8h',
  '720': '12h',
  D: '1d',
  W: '1w',
  M: '1M',
};

function hlInterval(timeframe: string): string {
  const interval = HL_INTERVALS[canonicalTimeframe(timeframe)];
  if (!interval) throw new Error(`Unsupported timeframe: ${timeframe}`);
  return interval;
}

interface HlUniverseEntry {
  name: string;
  szDecimals?: number;
  isDelisted?: boolean;
}

interface HlAssetCtx {
  markPx?: string;
  oraclePx?: string;
  funding?: string;
  dayNtlVlm?: string;
  prevDayPx?: string;
}

interface HlCandle {
  t: number;
  T: number;
  s: string;
  i: string;
  o: string;
  h: string;
  l: string;
  c: string;
  v: string;
}

function number(value: string | number | undefined): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function hyperliquidInstrument(row: HlUniverseEntry): Instrument {
  return makeInstrument({
    venue: 'hyperliquid',
    nativeId: row.name,
    base: row.name,
    quote: 'USD',
    kind: 'perp',
    velaSymbol: `HYPERLIQUID:${row.name}`,
    pricePrecision: 6,
  });
}

export function hyperliquidTicker(
  instrument: Instrument,
  ctx: HlAssetCtx | undefined,
): VenueTicker | null {
  if (!ctx) return null;
  const last = number(ctx.markPx) ?? number(ctx.oraclePx);
  const prev = number(ctx.prevDayPx);
  return {
    instrument,
    last,
    change24h: last != null && prev ? ((last - prev) / prev) * 100 : null,
    quoteVolume: number(ctx.dayNtlVlm),
    funding: number(ctx.funding),
    nextFunding: null,
  };
}

export function hyperliquidBar(row: HlCandle): VenueBar {
  return {
    openTime: Number(row.t),
    closeTime: Number(row.T),
    open: Number(row.o),
    high: Number(row.h),
    low: Number(row.l),
    close: Number(row.c),
    volume: Number(row.v),
  };
}

/** The siebly client throws `HyperliquidApiError` with `status` and `exchangeCode`. */
function isRateLimit(error: unknown): boolean {
  if (error instanceof VenueRateLimitError) return true;
  const status =
    typeof error === 'object' && error !== null
      ? (error as { status?: unknown }).status
      : undefined;
  if (status === 429) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /rate limit|too many requests/i.test(message);
}

function hlToken(token: string): { interval: string; coin: string } {
  const [interval, coin] = token.split('|');
  return { interval: interval!, coin: coin! };
}

const HYPERLIQUID_STREAM: WsSpec = {
  label: 'hyperliquid',
  url: 'wss://api.hyperliquid.xyz/ws',
  batchSize: 100,
  token(instrument: Instrument, timeframe: string): string {
    return `${hlInterval(timeframe)}|${instrument.nativeId}`;
  },
  subscribe: (tokens) =>
    tokens.map((token) => ({
      method: 'subscribe',
      subscription: { type: 'candle', ...hlToken(token) },
    })),
  unsubscribe: (tokens) =>
    tokens.map((token) => ({
      method: 'unsubscribe',
      subscription: { type: 'candle', ...hlToken(token) },
    })),
  parse(raw) {
    const message = JSON.parse(raw) as {
      channel?: string;
      data?: {
        t: number;
        s: string;
        i: string;
        o: string;
        h: string;
        l: string;
        c: string;
        v: string;
      };
    };
    if (message.channel !== 'candle' || !message.data) return [];
    const row = message.data;
    return [
      {
        token: `${row.i}|${row.s}`,
        openTime: Number(row.t),
        open: Number(row.o),
        high: Number(row.h),
        low: Number(row.l),
        close: Number(row.c),
        volume: Number(row.v),
      },
    ];
  },
  ping: { everyMs: 30_000, message: { method: 'ping' } },
};

/**
 * Hyperliquid USDC-margined perpetual adapter. Public info endpoint only; the
 * venue serves roughly the latest 5000 candles per interval, so it is a
 * recent-history source rather than a deep-backfill one.
 */
export class HyperliquidVenueAdapter implements VenueAdapter {
  readonly id = 'hyperliquid';
  readonly label = 'Hyperliquid';
  readonly capabilities = {
    markets: ['perp'] as Array<'perp'>,
    stream: false,
    funding: true,
    trading: false,
  };
  readonly rateLimit = HYPERLIQUID_RATE_LIMIT;

  // Public info only; no credentials.
  private readonly client = new RestClient({}, { timeout: REQUEST_TIMEOUT_MS });
  private readonly limiter = new RateLimiter(HYPERLIQUID_RATE_LIMIT);
  private instrumentsPromise: Promise<Instrument[]> | null = null;

  createStream(fetchLatest: KlineFetcher): BarsStream {
    return new VenueKlineStream(HYPERLIQUID_STREAM, fetchLatest);
  }

  /** The SDK is the transport; the adapter's limiter stays the scheduler. */
  private async info<T>(
    type: HlInfoType,
    fn: () => Promise<T>,
    signal?: AbortSignal,
    priority?: RequestPriority,
  ): Promise<T> {
    try {
      return await this.limiter.run(
        { bucket: 'weight', cost: hyperliquidWeight(type), signal, priority },
        fn,
      );
    } catch (error) {
      if (isRateLimit(error)) {
        this.limiter.pauseFor(60_000);
        throw new VenueRateLimitError('Hyperliquid rate limit', {
          banned: false,
          retryAfterMs: 60_000,
        });
      }
      throw error;
    }
  }

  async listInstruments(signal?: AbortSignal): Promise<Instrument[]> {
    if (!this.instrumentsPromise) {
      this.instrumentsPromise = this.info<{ universe: HlUniverseEntry[] }>(
        'meta',
        () => this.client.getPerpMetadata(),
        signal,
      )
        .then((meta) =>
          (meta.universe ?? [])
            .filter((row) => row.name && !row.isDelisted)
            .map(hyperliquidInstrument),
        )
        .catch((error) => {
          this.instrumentsPromise = null;
          throw error;
        });
    }
    return this.instrumentsPromise;
  }

  async fetchTickers(signal?: AbortSignal): Promise<VenueTicker[]> {
    const [instruments, data] = await Promise.all([
      this.listInstruments(signal),
      this.info<[{ universe?: HlUniverseEntry[] }, HlAssetCtx[]]>(
        'metaAndAssetCtxs',
        () => this.client.getPerpAssetContexts(),
        signal,
      ),
    ]);
    const contexts = data[1] ?? [];
    const byName = new Map(
      (data[0]?.universe ?? []).map((row, index) => [row.name, contexts[index]]),
    );
    return instruments.flatMap((instrument) => {
      const ticker = hyperliquidTicker(instrument, byName.get(instrument.nativeId));
      return ticker ? [ticker] : [];
    });
  }

  async fetchBars(
    instrument: Instrument,
    timeframe: string,
    bars: number,
    signal?: AbortSignal,
    opts: VenueFetchOptions = {},
  ): Promise<VenueBar[]> {
    const interval = hlInterval(timeframe);
    const wanted = Math.max(1, Math.min(5000, Math.floor(bars)));
    const end = opts.to ?? Date.now();
    const start = opts.from ?? end - (wanted + 2) * timeframeMs(timeframe);
    // `submitRawInfoRequest` avoids the SDK's `getCandles` metadata preload:
    // every candle call stays one `/info` request, as the weight model expects.
    const candles = await this.info<HlCandle[]>(
      'candleSnapshot',
      () =>
        this.client.submitRawInfoRequest<HlCandle[]>({
          type: 'candleSnapshot',
          req: {
            coin: instrument.nativeId,
            interval,
            startTime: Math.floor(start),
            endTime: Math.floor(end),
          },
        }),
      signal,
      opts.priority,
    );
    this.limiter.debit(
      'weight',
      hyperliquidWeight('candleSnapshot', candles.length) - hyperliquidWeight('candleSnapshot'),
    );
    const now = Date.now();
    const confirmedOnly = opts.includeForming !== true;
    return candles
      .map(hyperliquidBar)
      .filter(
        (bar) =>
          (!confirmedOnly || bar.closeTime <= now) &&
          (opts.from == null || bar.openTime >= opts.from) &&
          (opts.to == null || bar.openTime <= opts.to),
      )
      .sort((a, b) => a.openTime - b.openTime)
      .slice(-wanted);
  }
}
