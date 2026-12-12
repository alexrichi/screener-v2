import type { Instrument, VenueBar } from '../types';

export {
  BinanceKlineStream,
  PollingBarsStream,
  SPOT_WS_URL,
  klineToBar,
  type BarsStream,
  type BarsSubscriptionOptions,
} from './stream';
export { VenueKlineStream, type ParsedBar, type WsSpec } from './ws';

/** The hub bar fetch an adapter's stream polls when its venue socket stalls. */
export type KlineFetcher = (
  instrument: Instrument,
  timeframe: string,
) => Promise<VenueBar[]>;
