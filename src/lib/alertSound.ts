import type { AlertSoundId } from '../types';

export const ALERT_SOUNDS: ReadonlyArray<{ value: AlertSoundId; label: string }> = [
  { value: 'beep', label: 'Beep' },
  { value: 'chime', label: 'Chime' },
  { value: 'bell', label: 'Bell' },
  { value: 'none', label: 'None' },
];

export function isAlertSound(value: unknown): value is AlertSoundId {
  return value === 'beep' || value === 'chime' || value === 'bell' || value === 'none';
}

interface Tone {
  frequency: number;
  /** Seconds after the context starts. */
  start: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
}

const TONES: Record<Exclude<AlertSoundId, 'none'>, Tone[]> = {
  beep: [{ frequency: 880, start: 0, duration: 0.18, gain: 0.08 }],
  chime: [
    { frequency: 659.25, start: 0, duration: 0.12, gain: 0.07 },
    { frequency: 880, start: 0.12, duration: 0.16, gain: 0.07 },
  ],
  bell: [{ frequency: 1046.5, start: 0, duration: 0.9, gain: 0.08, type: 'triangle' }],
};

/** Short WebAudio cue; audio is a bonus, never a failure. */
export function playAlertSound(id: AlertSoundId): void {
  if (id === 'none') return;
  try {
    const Ctor = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!Ctor) return;
    const context = new Ctor();
    let last: OscillatorNode | null = null;
    for (const tone of TONES[id]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = tone.type ?? 'sine';
      oscillator.frequency.value = tone.frequency;
      const start = context.currentTime + tone.start;
      const end = start + tone.duration;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(tone.gain, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(end);
      last = oscillator;
    }
    last?.addEventListener('ended', () => void context.close());
  } catch {
    /* audio is a bonus, never a failure */
  }
}
