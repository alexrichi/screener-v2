import { describe, expect, it, vi } from 'vitest';
import { VenueRateLimitError } from '../src/venues/rateLimit';

const state = vi.hoisted(() => ({ fail: false }));

vi.mock('binance', () => {
  class Client {
    getExchangeInfo() {
      return Promise.resolve({ symbols: [] });
    }

    get24hrChangeStatistics() {
      return Promise.resolve([]);
    }

    getMarkPrice() {
      return Promise.resolve([]);
    }

    getKlines() {
      if (state.fail) {
        return Promise.reject({ code: -1003, message: 'Too many requests' });
      }
      return Promise.resolve([
        [1_700_000_000_000, '100', '101', '99', '100.5', '12', 1_700_000_059_999],
      ]);
    }

    getRateLimitStates() {
      return { 'x-mbx-used-weight-1m': 2200 };
    }
  }

  return { MainClient: Client, USDMClient: Client };
});

import { binanceUsedWeight, fetchKlines } from '../src/lib/binance';

describe('binance transport', () => {
  it('maps klines and observes the SDK weight header', async () => {
    const bars = await fetchKlines('BTCUSDT', '15', 2, undefined, {
      includeForming: true,
    });

    expect(bars).toEqual([
      {
        openTime: 1_700_000_000_000,
        closeTime: 1_700_000_059_999,
        open: 100,
        high: 101,
        low: 99,
        close: 100.5,
        volume: 12,
      },
    ]);
    expect(binanceUsedWeight('perp')).toBe(2200);
  });

  it('maps the SDK rate-limit error', async () => {
    state.fail = true;
    try {
      await expect(fetchKlines('BTCUSDT', '15', 2)).rejects.toBeInstanceOf(
        VenueRateLimitError,
      );
    } finally {
      state.fail = false;
    }
  });
});
