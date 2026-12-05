import { describe, expect, it } from 'vitest';
import { isSettings } from '../src/lib/settings';

const base = {
  topN: 100,
  scanBars: 500,
  refreshSeconds: 60,
  scanTimeframe: '15',
  defaultLayout: '1',
};

describe('isSettings alert sound', () => {
  it('accepts settings saved before the sound choice existed', () => {
    expect(isSettings(base)).toBe(true);
  });

  it('accepts every preset and rejects an unknown one', () => {
    for (const alertSound of ['beep', 'chime', 'bell', 'none']) {
      expect(isSettings({ ...base, alertSound })).toBe(true);
    }
    expect(isSettings({ ...base, alertSound: 'drum' })).toBe(false);
  });
});
