import { describe, expect, it } from 'vitest';
import { ALERT_SOUNDS, isAlertSound } from '../src/lib/alertSound';

describe('alert sound', () => {
  it('lists the four presets', () => {
    expect(ALERT_SOUNDS.map((sound) => sound.value)).toEqual([
      'beep',
      'chime',
      'bell',
      'none',
    ]);
  });

  it('accepts only the presets', () => {
    for (const sound of ALERT_SOUNDS) expect(isAlertSound(sound.value)).toBe(true);
    expect(isAlertSound('drum')).toBe(false);
    expect(isAlertSound(undefined)).toBe(false);
    expect(isAlertSound(null)).toBe(false);
  });
});
