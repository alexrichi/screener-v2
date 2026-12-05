import { describe, expect, it } from 'vitest';
import {
  parsePriceInput,
  priceDecimals,
  tickDecimals,
} from '../src/lib/priceAlert';

describe('tickDecimals', () => {
  it('reads the fractional digits of the tick, capped at 8', () => {
    expect(tickDecimals(undefined)).toBe(2);
    expect(tickDecimals(0)).toBe(2);
    expect(tickDecimals(Number.NaN)).toBe(2);
    expect(tickDecimals(1)).toBe(0);
    expect(tickDecimals(0.1)).toBe(1);
    expect(tickDecimals(0.00001)).toBe(5);
    expect(tickDecimals(0.000000001)).toBe(8);
  });
});

describe('priceDecimals', () => {
  it('counts the digits after the last dot', () => {
    expect(priceDecimals('61 733.2')).toBe(1);
    expect(priceDecimals('0.00012')).toBe(5);
    expect(priceDecimals('61733')).toBe(0);
    expect(priceDecimals('1,234.50')).toBe(2);
    expect(priceDecimals('0.000000001')).toBe(8);
  });
});

describe('parsePriceInput', () => {
  it('strips grouping and returns NaN for garbage', () => {
    expect(parsePriceInput('61 733.2')).toBe(61_733.2);
    expect(parsePriceInput('0.00012')).toBe(0.00012);
    expect(parsePriceInput('1,234.5')).toBe(1234.5);
    expect(parsePriceInput('')).toBe(0);
    expect(parsePriceInput('abc')).toBeNaN();
  });
});


