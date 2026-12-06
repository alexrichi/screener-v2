import { useSyncExternalStore } from 'react';

const DEFAULT_STATUS: ScreenerUpdateStatus = { state: 'idle', available: false };
const DEFAULT_PREFS: ScreenerUpdatePrefs = { autoCheck: true, installOnQuit: false };

/** Latest updater state pushed by the main process; shared by the title bar and Settings. */
let status: ScreenerUpdateStatus = DEFAULT_STATUS;
/** Updater preferences; defaults until the desktop process answers. */
let prefs: ScreenerUpdatePrefs = DEFAULT_PREFS;
let initialized = false;
const listeners = new Set<() => void>();

function bridge(): Window['screenerWindow'] | undefined {
  return typeof window === 'undefined' ? undefined : window.screenerWindow;
}

function emit(): void {
  for (const listener of listeners) listener();
}

function setStatus(next: ScreenerUpdateStatus): void {
  const merged = applyStatus(status, next);
  if (merged === status) return;
  status = merged;
  emit();
}

function setPrefs(next: ScreenerUpdatePrefs): void {
  if (
    next.autoCheck === prefs.autoCheck &&
    next.installOnQuit === prefs.installOnQuit
  ) {
    return;
  }
  prefs = next;
  emit();
}

/** One preload subscription for the whole page; the store owns it. */
function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;
  const api = bridge();
  if (!api) return;
  void api.getUpdateStatus().then(setStatus).catch(() => {});
  void api.getUpdatePrefs().then(setPrefs).catch(() => {});
  api.onUpdateStatus(setStatus);
}

function subscribe(listener: () => void): () => void {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getStatus(): ScreenerUpdateStatus {
  return status;
}

function getPrefs(): ScreenerUpdatePrefs {
  return prefs;
}

export interface UpdateAction {
  label: string;
  run: 'check' | 'install';
  description?: string;
}

/** Maps one status to the button Settings shows. Pure so it stays testable. */
export function updateAction(current: ScreenerUpdateStatus): UpdateAction {
  if (current.state === 'downloaded') {
    return {
      label: 'Install and restart',
      run: 'install',
      description: current.version
        ? `Screener ${current.version} is ready to install.`
        : 'The update is ready to install.',
    };
  }
  if (!current.available) {
    return {
      label: 'Check now',
      run: 'check',
      description: 'Updates are available in the desktop build.',
    };
  }
  switch (current.state) {
    case 'checking':
      return { label: 'Check now', run: 'check', description: 'Checking for updates…' };
    case 'available':
    case 'downloading':
      return {
        label: 'Check now',
        run: 'check',
        description:
          current.percent !== undefined
            ? `Downloading ${Math.round(current.percent)}%`
            : 'Downloading the update…',
      };
    case 'error':
      return {
        label: 'Check now',
        run: 'check',
        description: current.message ?? 'Update check failed.',
      };
    default:
      return { label: 'Check now', run: 'check' };
  }
}

/**
 * A downloaded update stays sticky: background re-checks report the same version
 * as checking/idle/available and must not hide the install button. Another
 * version, or a real error, replaces it.
 */
export function applyStatus(
  current: ScreenerUpdateStatus,
  next: ScreenerUpdateStatus,
): ScreenerUpdateStatus {
  if (current.state !== 'downloaded') return next;
  if (next.state === 'downloaded' || next.state === 'error') return next;
  if (next.version !== undefined && next.version !== current.version) return next;
  return current;
}

export function useUpdateStatus(): ScreenerUpdateStatus {
  return useSyncExternalStore(subscribe, getStatus, getStatus);
}

export function useUpdatePrefs(): ScreenerUpdatePrefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}

export async function checkForUpdates(): Promise<ScreenerUpdateStatus> {
  const api = bridge();
  if (!api) return status;
  setStatus({ ...status, state: 'checking' });
  try {
    const next = await api.checkForUpdates();
    if (next) setStatus(next);
    return next ?? status;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    setStatus({ ...status, state: 'error', message });
    return status;
  }
}

export function installUpdate(): void {
  bridge()?.installUpdate();
}

export async function setUpdatePrefs(
  patch: Partial<ScreenerUpdatePrefs>,
): Promise<void> {
  setPrefs({ ...prefs, ...patch });
  const api = bridge();
  if (!api) return;
  try {
    setPrefs(await api.setUpdatePrefs(patch));
  } catch {
    /* keep the optimistic value; the next status read re-syncs */
  }
}
