import { savedLibraryId } from './indicatorState';

export interface SavedScriptSource {
  id: string;
  source: string;
}

export interface SavedScriptHandle {
  readonly source?: string;
  updateCode(source: string): Promise<{ ok: boolean }>;
}

export interface SavedScriptUpdate<T extends SavedScriptHandle> {
  handle: T;
  source: string;
}

/**
 * Chart copies whose stored source lags the library item. The library is the
 * source of truth for its copies; `updateCode` re-runs in place and keeps the
 * previous code if the new one fails.
 */
export function savedScriptUpdates<T extends SavedScriptHandle>(
  instances: readonly { id?: string; handle?: T | null }[],
  scripts: readonly SavedScriptSource[],
): SavedScriptUpdate<T>[] {
  const byId = new Map(scripts.map((script) => [script.id, script.source]));
  const updates: SavedScriptUpdate<T>[] = [];
  for (const instance of instances) {
    const handle = instance.handle;
    if (!handle) continue;
    const libraryId = savedLibraryId(instance.id ?? '');
    if (!libraryId) continue;
    const source = byId.get(libraryId);
    if (source === undefined || handle.source === source) continue;
    updates.push({ handle, source });
  }
  return updates;
}
