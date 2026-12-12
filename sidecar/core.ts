import { BinanceVenueAdapter } from '../src/venues/binance';
import { BinanceSpotVenueAdapter } from '../src/venues/binanceSpot';
import { BitgetVenueAdapter } from '../src/venues/bitget';
import { BybitVenueAdapter } from '../src/venues/bybit';
import { CoinbaseVenueAdapter } from '../src/venues/coinbase';
import { HyperliquidVenueAdapter } from '../src/venues/hyperliquid';
import { OkxVenueAdapter } from '../src/venues/okx';
import { PollingBarsStream, type BarsStream } from '../src/venues/streams';
import type { Instrument, VenueAdapter } from '../src/venues/types';
import type {
  AlertEvent,
  AlertRunnerRule,
  ScreenerConfig,
  VenueId,
} from '../src/types';
import { AlertService } from './alerts';
import { VenueHub } from './hub';
import { ScreenerService } from './screener';

export interface ScreenerCoreOptions {
  /** Persisted/operator screener settings; the host reads the environment. */
  screenerConfig: ScreenerConfig;
  /** Fire-and-forget Telegram delivery; the host owns the token. */
  onTelegram?: (event: AlertEvent, rule: AlertRunnerRule) => void;
}

export interface ScreenerCore {
  hubs: Map<VenueId, VenueHub>;
  streams: Map<VenueId, BarsStream>;
  screener: ScreenerService;
  alerts: AlertService;
}

/**
 * The headless screener: venue adapters, their kline streams, the table service
 * and alert evaluation. It owns no HTTP, WebSocket server, Electron or renderer
 * state; the sidecar host wires transport around it.
 */
export function createScreenerCore(options: ScreenerCoreOptions): ScreenerCore {
  // Spot and USDⓈ-M are separate services: their kline sockets, limits and
  // failures stay apart.
  const adapters: Array<[VenueId, VenueAdapter]> = [
    ['binance', new BinanceVenueAdapter()],
    ['binance_spot', new BinanceSpotVenueAdapter()],
    ['okx', new OkxVenueAdapter()],
    ['bybit', new BybitVenueAdapter()],
    ['bitget', new BitgetVenueAdapter()],
    ['hyperliquid', new HyperliquidVenueAdapter()],
    ['coinbase', new CoinbaseVenueAdapter()],
  ];

  const hubs = new Map<VenueId, VenueHub>(
    adapters.map(([venue, adapter]) => [venue, new VenueHub(adapter)] as const),
  );

  const barsFor =
    (venue: VenueId) => (instrument: Instrument, timeframe: string) =>
      hubs.get(venue)!.getBars(instrument, timeframe, 2, { includeForming: true });

  // Each adapter owns its venue's stream transport; an adapter without one
  // falls back to the shared polling stream, so the core stays uniform.
  const streams = new Map<VenueId, BarsStream>(
    adapters.map(([venue, adapter]) => {
      const fetchLatest = barsFor(venue);
      const stream =
        adapter.createStream?.(fetchLatest) ?? new PollingBarsStream(fetchLatest);
      return [venue, stream] as const;
    }),
  );

  const screener = new ScreenerService({
    hubs,
    streams,
    config: options.screenerConfig,
  });

  // Alert rules and their event log are owned by the process, not by a renderer
  // connection: jobs keep running between sockets and survive a sidecar restart.
  const alerts = new AlertService({
    hubs,
    streams,
    telegram: options.onTelegram,
  });

  return { hubs, streams, screener, alerts };
}
