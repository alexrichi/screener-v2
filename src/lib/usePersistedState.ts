import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

function read<T>(key: string, fallback: T, validate: (value: unknown) => value is T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return validate(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export interface PersistedOptions {
  /** Adopt writes from other windows through `storage` events. Default true. */
  sync?: boolean;
}

export function usePersistedState<T>(
  key: string,
  fallback: T,
  validate: (value: unknown) => value is T,
  options: PersistedOptions = {},
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => read(key, fallback, validate));
  const keyRef = useRef(key);
  keyRef.current = key;
  const validateRef = useRef(validate);
  validateRef.current = validate;
  const valueRef = useRef(value);
  valueRef.current = value;
  const sync = options.sync !== false;

  useEffect(() => {
    try {
      const raw = JSON.stringify(value);
      if (localStorage.getItem(keyRef.current) !== raw) {
        localStorage.setItem(keyRef.current, raw);
      }
    } catch {
      /* storage can be unavailable or full — the app still works in memory */
    }
  }, [value]);

  useEffect(() => {
    if (!sync) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== keyRef.current || event.newValue === null) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(event.newValue);
      } catch {
        return;
      }
      if (!validateRef.current(parsed)) return;
      if (JSON.stringify(parsed) === JSON.stringify(valueRef.current)) return;
      setValue(parsed);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [sync]);

  const set = useCallback<Dispatch<SetStateAction<T>>>((next) => {
    setValue(next);
  }, []);

  return [value, set];
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}
