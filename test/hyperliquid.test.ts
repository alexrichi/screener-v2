import { describe, expect, it } from 'vitest';
import {
  hyperliquidBar,
  hyperliquidInstrument,
  hyperliquidTicker,
} from '../src/venues/hyperliquid';

describe('hyperliquid mapping', () => {
  it('maps a universe entry to a perp instrument', () => {
    const instrument = hyperliquidInstrument({ name: 'BTC', szDecimals: 5 });

    expect(instrument).toMatchObject({
      key: 'hyperliquid:perp:BTC',
      venue: 'hyperliquid',
      nativeId: 'BTC',
      display: 'BTCUSD.P',
      velaSymbol: 'HYPERLIQUID:BTC',
      base: 'BTC',
      quote: 'USD',
      kind: 'perp',
      pricePrecision: 6,
    });
  });

  it('maps an asset context to a ticker', () => {
    const instrument = hyperliquidInstrument({ name: 'BTC' });
    const ticker = hyperliquidTicker(instrument, {
      markPx: '110',
      prevDayPx: '100',
      dayNtlVlm: '12345',
      funding: '0.0001',
    });

    expect(ticker).toMatchObject({
      instrument,
      last: 110,
      change24h: 10,
      quoteVolume: 12345,
      funding: 0.0001,
      nextFunding: null,
    });
  });

  it('returns null without an asset context', () => {
    expect(hyperliquidTicker(hyperliquidInstrument({ name: 'ETH' }), undefined)).toBeNull();
  });

  it('maps a candle row', () => {
    expect(
      hyperliquidBar({
        t: 1_700_000_000_000,
        T: 1_700_000_059_999,
        s: 'BTC',
        i: '1m',
        o: '100',
        h: '101',
        l: '99',
        c: '100.5',
        v: '12',
      }),
    ).toEqual({
      openTime: 1_700_000_000_000,
      closeTime: 1_700_000_059_999,
      open: 100,
      high: 101,
      low: 99,
      close: 100.5,
      volume: 12,
    });
  });
});
