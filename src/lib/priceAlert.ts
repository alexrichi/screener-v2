import type {
  AlertPriceCondition,
  PriceAlertFrequency,
  VenueId,
} from '../types';

/** Everything the context menu hands the price-alert dialog. */
export interface PriceAlertSeed {
  price: number;
  /** Display price (`61 733.2`), already rounded to the chart's tick. */
  priceText: string;
  /** Decimal places used by the target's tick. */
  decimals: number;
  venue: VenueId;
  velaSymbol: string;
  symbol: string;
  timeframe: string;
}

export const PRICE_ALERT_CONDITIONS: ReadonlyArray<{
  value: AlertPriceCondition;
  label: string;
}> = [
  { value: 'crossing', label: 'Crossing' },
  { value: 'crossing-up', label: 'Crossing Up' },
  { value: 'crossing-down', label: 'Crossing Down' },
];

export const PRICE_ALERT_FREQUENCIES: ReadonlyArray<{
  value: PriceAlertFrequency;
  label: string;
}> = [
  { value: 'once', label: 'Only once' },
  { value: 'every-time', label: 'Every time' },
];

/** Decimal places of a price tick, matching the axis width. */
export function tickDecimals(mintick: number | undefined): number {
  if (!mintick || !Number.isFinite(mintick) || mintick <= 0) return 2;
  const text = mintick.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : Math.min(8, text.length - dot - 1);
}

/** Decimals shown by a display price (`61 733.2` -> 1, `61733` -> 0). */
export function priceDecimals(priceText: string): number {
  const text = priceText.replace(/[\s,]/g, '');
  const dot = text.lastIndexOf('.');
  if (dot < 0) return 0;
  const digits = text.slice(dot + 1).replace(/\D/g, '');
  return Math.min(8, digits.length);
}

/** A typed price with grouping stripped; garbage becomes `NaN`. */
export function parsePriceInput(value: string): number {
  return Number(value.replace(/[\s,]/g, ''));
}

export function priceConditionLabel(condition: AlertPriceCondition): string {
  return (
    PRICE_ALERT_CONDITIONS.find((entry) => entry.value === condition)?.label ?? 'Crossing'
  );
}

export function priceFrequencyLabel(frequency: PriceAlertFrequency): string {
  return (
    PRICE_ALERT_FREQUENCIES.find((entry) => entry.value === frequency)?.label ?? 'Only once'
  );
}

export function defaultPriceAlertName(
  symbol: string,
  condition: AlertPriceCondition,
  priceText: string,
): string {
  return `${symbol} ${priceConditionLabel(condition)} ${priceText}`;
}
