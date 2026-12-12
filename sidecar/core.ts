import { BinanceVenueAdapter } from '../src/venues/binance';
import { BinanceSpotVenueAdapter } from '../src/venues/binanceSpot';
import { BitgetVenueAdapter } from '../src/venues/bitget';
import { BybitVenueAdapter } from '../src/venues/bybit';
import { CoinbaseVenueAdapter } from '../src/venues/coinbase';
import { HyperliquidVenueAdapter } from '../src/venues/hyperliquid';
import { OkxVenueAdapter } from '../src/venues/okx';
import type { Instrument } from '../src/venues/types';
import type {
  AlertEvent,
  AlertRunnerRule,
  ScreenerConfig,
  VenueId,
} from '../src/types';
import { AlertService } from './alerts';
import { VenueHub } from './hub';
import { ScreenerService } from './screener';
import {
  BinanceKlineStream,
  PollingBarsStream,
  SPOT_WS_URL,
  type BarsStream,
} from './stream';
import { VenueKlineStream } from './ws';
import {
  BITGET_STREAM,
  BYBIT_STREAM,
  HYPERLIQUID_STREAM,
  OKX_STREAM,
} from './venueStreams';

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
  const hubs = new Map<VenueId, VenueHub>([
    ['binance', new VenueHub(new BinanceVenueAdapter())],
    ['binance_spot', new VenueHub(new BinanceSpotVenueAdapter())],
    ['okx', new VenueHub(new OkxVenueAdapter())],
    ['bybit', new VenueHub(new BybitVenueAdapter())],
    ['bitget', new VenueHub(new BitgetVenueAdapter())],
    ['hyperliquid', new VenueHub(new HyperliquidVenueAdapter())],
    ['coinbase', new VenueHub(new CoinbaseVenueAdapter())],
  ]);

  const barsFor =
    (venue: VenueId) => (instrument: Instrument, timeframe: string) =>
      hubs.get(venue)!.getBars(instrument, timeframe, 2, { includeForming: true });

  const streams = new Map<VenueId, BarsStream>([
    // Spot and USDⓈ-M are separate services: their kline sockets, limits and
    // failures stay apart.
    ['binance', new BinanceKlineStream(barsFor('binance'))],
    ['binance_spot', new BinanceKlineStream(barsFor('binance_spot'), SPOT_WS_URL)],
    ['okx', new VenueKlineStream(OKX_STREAM, barsFor('okx'))],
    ['bybit', new VenueKlineStream(BYBIT_STREAM, barsFor('bybit'))],
    ['bitget', new VenueKlineStream(BITGET_STREAM, barsFor('bitget'))],
    ['hyperliquid', new VenueKlineStream(HYPERLIQUID_STREAM, barsFor('hyperliquid'))],
    // Coinbase has no candle socket; the same stream contract is polling.
    ['coinbase', new PollingBarsStream(barsFor('coinbase'))],
  ]);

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
