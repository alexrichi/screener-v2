import { savedLibraryId } from '../indicatorState';
import { templateSourceHash } from '../indicatorTemplates';
import type { Migration, MigrationStorage } from './types';

const TEMPLATES_KEY = 'screener.settingsTemplates.v1';
const LIBRARY_KEY = 'screener.indicators.v1';
const LAYOUTS_KEY = 'screener.layouts.v1';
const WORKSPACE_PREFIX = 'screener-v2:ws:';
const SCRIPT_PREFIX = 'indicator:script:';
const SAVED_PREFIX = 'indicator:saved:';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTemplate(value: unknown): value is Record<string, unknown> {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.updatedAt === 'number' &&
    'payload' in value
  );
}

function readJson(storage: MigrationStorage, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw === null ? undefined : (JSON.parse(raw) as unknown);
  } catch {
    // Malformed data stays as it is; the app's validators fall back to defaults.
    return undefined;
  }
}

function writeJson(storage: MigrationStorage, key: string, value: unknown): void {
  storage.setItem(key, JSON.stringify(value));
}

function storageKeys(storage: MigrationStorage): string[] {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key) keys.push(key);
  }
  return keys;
}

function remember(
  found: Map<string, Set<string>>,
  source: string,
  libraryId: string,
): void {
  if (!libraryId) return;
  const hash = templateSourceHash(source);
  const ids = found.get(hash);
  if (ids) ids.add(libraryId);
  else found.set(hash, new Set([libraryId]));
}

/** Saved handles and their scripts in a workspace document's `charts[]`. */
function rememberCharts(state: unknown, found: Map<string, Set<string>>): void {
  if (!isObject(state) || !Array.isArray(state.charts)) return;
  for (const chart of state.charts) {
    if (!isObject(chart) || !isObject(chart.ext)) continue;
    const scripts = chart.ext['screener.scripts'];
    if (!Array.isArray(scripts)) continue;
    for (const entry of scripts) {
      if (!isObject(entry) || typeof entry.id !== 'string' || typeof entry.script !== 'string') {
        continue;
      }
      remember(found, entry.script, savedLibraryId(entry.id));
    }
  }
}

function entryName(entry: unknown): string {
  return isObject(entry) && typeof entry.name === 'string' ? entry.name.trim().toLowerCase() : '';
}

/** Templates saved before the Library id became the key were scoped by source hash. */
export const migration: Migration = {
  schema: 2,
  run(storage) {
    const document = readJson(storage, TEMPLATES_KEY);
    if (!isObject(document) || document.version !== 1 || !isObject(document.items)) return;
    const items = document.items;
    if (!Object.keys(items).some((scope) => scope.startsWith(SCRIPT_PREFIX))) return;

    const found = new Map<string, Set<string>>();
    const library = readJson(storage, LIBRARY_KEY);
    if (isObject(library) && Array.isArray(library.items)) {
      for (const item of library.items) {
        if (!isObject(item) || typeof item.id !== 'string' || typeof item.source !== 'string') {
          continue;
        }
        remember(found, item.source, item.id);
      }
    }

    for (const key of storageKeys(storage)) {
      if (key.startsWith(WORKSPACE_PREFIX)) rememberCharts(readJson(storage, key), found);
    }

    const layouts = readJson(storage, LAYOUTS_KEY);
    if (isObject(layouts) && Array.isArray(layouts.items)) {
      for (const item of layouts.items) {
        if (isObject(item)) rememberCharts(item.state, found);
      }
    }

    let changed = false;
    for (const [hash, libraryIds] of found) {
      const source = items[`${SCRIPT_PREFIX}${hash}`];
      if (!Array.isArray(source)) continue;
      for (const libraryId of libraryIds) {
        const scope = `${SAVED_PREFIX}${libraryId}`;
        const target = items[scope];
        const existing = Array.isArray(target) ? target : [];
        const names = new Set(existing.map(entryName).filter(Boolean));
        const added: Record<string, unknown>[] = [];
        for (const entry of source) {
          if (!isTemplate(entry)) continue;
          const name = entryName(entry);
          if (!name || names.has(name)) continue;
          names.add(name);
          added.push({ ...entry });
        }
        if (added.length === 0) continue;
        items[scope] = [...existing, ...added];
        changed = true;
      }
    }

    if (changed) writeJson(storage, TEMPLATES_KEY, document);
  },
};
