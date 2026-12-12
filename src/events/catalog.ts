import type { AlertEvent, ScreenerPatch, ScreenerSnapshot } from '../types';

/**
 * The app event catalog. Domain events only: high-frequency market data stays
 * in the batched sidecar frames and never travels through this map.
 *
 * New names are additive. A breaking payload change takes a new name, not a
 * silent shape change.
 */
export interface AppEventMap {
  'screener.snapshot': ScreenerSnapshot;
  'screener.patch': ScreenerPatch;
  'alert.event': AlertEvent[];
  'alert.replay': AlertEvent[];
  'alert.warning': { ruleId: string; message: string };
  'alert.error': { ruleId: string; error: string };
}

export type AppEventName = keyof AppEventMap & string;
