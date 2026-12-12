import type { RateLimitPolicy } from './types';

/** USDⓈ-M futures: 2400 weight per minute per IP. Spot is a separate venue. */
export const BINANCE_RATE_LIMIT: RateLimitPolicy = {
  maxConcurrent: 4,
  buckets: [{ id: 'weight', type: 'weight', limit: 2400, windowMs: 60_000 }],
};
