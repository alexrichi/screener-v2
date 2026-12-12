import { describe, expect, it } from 'vitest';
import {
  coinbaseBar,
  coinbaseInstrument,
  coinbaseTicker,
} from '../src/venues/coinbase';

describe('coinbase mapping', () => {
  it('maps a product to a spot instrument', () => {
    const instrument = coinbaseInstrument({
      id: 'BTC-USD',
      base_currency: 'BTC',
      quote_currency: 'USD',
      status: 'online',
      quote_increment: '0.01',
    });

    expect(instrument).toMatchObject({
      key: 'coinbase:spot:BTC-USD',
      venue: 'coinbase',
      nativeId: 'BTC-USD',
      display: 'BTC-USD',
      velaSymbol: 'COINBASE:BTC-USD',
      base: 'BTC',
      quote: 'USD',
      kind: 'spot',
      pricePrecision: 2,
    });
  });

  it('maps bulk 24h stats to a ticker', () => {
    const instrument = coinbaseInstrument({
      id: 'BTC-USD',
      base_currency: 'BTC',
      quote_currency: 'USD',
      status: 'online',
    });
    const ticker = coinbaseTicker(instrument, {
      stats_24hour: { open: '100', last: '110', volume: '5' },
    });

    expect(ticker).toMatchObject({
      instrument,
      last: 110,
      change24h: 10,
      quoteVolume: 550,
      funding: null,
      nextFunding: null,
    });
  });

  it('returns nulls when a product has no stats', () => {
    const instrument = coinbaseInstrument({
      id: 'ETH-USD',
      base_currency: 'ETH',
      quote_currency: 'USD',
      status: 'online',
    });

    expect(coinbaseTicker(instrument, undefined)).toMatchObject({
      last: null,
      change24h: null,
      quoteVolume: null,
    });
  });

  it('maps a candle row with the Coinbase field order', () => {
    expect(coinbaseBar([1_700_000_000, 99, 101, 100, 100.5, 12], 60_000)).toEqual({
      openTime: 1_700_000_000_000,
      closeTime: 1_700_000_000_000 + 59_999,
      open: 100,
      high: 101,
      low: 99,
      close: 100.5,
      volume: 12,
    });
  });
});
