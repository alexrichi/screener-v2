import { describe, expect, it } from 'vitest';
import { runMigrations, type MigrationStorage } from '../src/lib/migrations';
import { migration as savedTemplatesMigration } from '../src/lib/migrations/2-saved-indicator-templates';
import { templateSourceHash } from '../src/lib/indicatorTemplates';
import { VENUE_IDS } from '../src/venues/catalog';

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  const storage = {
    get length() {
      return map.size;
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    json<T>(key: string): T {
      return JSON.parse(map.get(key) ?? 'null') as T;
    },
    raw: map,
  };
  return storage satisfies MigrationStorage & { json<T>(key: string): T };
}

const SCHEMA_KEY = 'screener.schemaVersion';

/** The storage shape the released 0.3.0 wrote: spot still lived under `binance`. */
function legacyProfile() {
  return memoryStorage({
    'screener.appVersion': '0.3.0',
    'screener.settings': JSON.stringify({
      minVolume: 5_000_000,
      topN: 100,
      scanTimeframe: '15',
      scanBars: 500,
      refreshSeconds: 5,
      defaultLayout: '1',
    }),
    'screener.favorites.v2': JSON.stringify({
      version: 2,
      activeListId: 'default',
      lists: [{ id: 'default', name: 'Default', items: ['binance:spot:BTCUSDT'] }],
    }),
    'screener.orderflow.v2': JSON.stringify({
      version: 1,
      tab: 'book',
      venues: ['binance:spot', 'okx:perp'],
      symbols: { 'BINANCE:BTCUSDT': { venues: ['binance:spot'], grouping: 10 } },
    }),
    'screener.alerts.rules.v1': JSON.stringify([
      {
        kind: 'price',
        id: 'r1',
        target: {
          kind: 'instrument',
          venue: 'binance',
          velaSymbol: 'BINANCE:BTCUSDT',
          symbol: 'BTCUSDT',
        },
      },
    ]),
    'screener.tabs': JSON.stringify([
      { id: 'main', symbol: 'BINANCE:BTCUSDT', altSymbol: 'BINANCE:BTCUSDT.P' },
    ]),
    'screener.alerts.log.v1': JSON.stringify({
      version: 1,
      events: [
        {
          id: 'evt-spot',
          kind: 'rule',
          venue: 'binance',
          velaSymbol: 'BINANCE:BTCUSDT',
          symbol: 'BTCUSDT',
          source: 'PrecSniper',
          message: 'Long',
          time: 1,
        },
        {
          id: 'evt-okx',
          kind: 'rule',
          venue: 'okx',
          velaSymbol: 'OKX:BTC-USDT-SWAP',
          symbol: 'BTC-USDT-SWAP',
          source: 'PrecSniper',
          message: 'Long',
          time: 2,
        },
      ],
      lastReadAt: 0,
      clearedAt: 0,
    }),
    'screener.layouts.v1': JSON.stringify({
      version: 1,
      items: [
        {
          id: 'l1',
          name: 'Spot',
          symbol: 'BINANCE:BTCUSDT',
          altSymbol: 'BINANCE:ETHUSDT.P',
          state: {
            version: 1,
            layout: '1',
            charts: [{ id: 'c1', symbol: 'BINANCE:BTCUSDT' }],
          },
        },
      ],
    }),
    'screener-v2:ws:main': JSON.stringify({
      version: 1,
      layout: '1',
      charts: [
        {
          id: 'c1',
          symbol: 'BINANCE:BTCUSDT',
          ext: { 'screener.scale': { symbol: 'BINANCE:BTCUSDT', timeframe: '15', bars: 200 } },
        },
      ],
    }),
  });
}

describe('storage migrations', () => {
  it('stamps a fresh store with the latest schema', () => {
    const storage = memoryStorage();
    const report = runMigrations(storage);
    expect(report).toMatchObject({ from: 0, to: 2, applied: [1, 2], status: 'upgraded' });
    expect(storage.getItem(SCHEMA_KEY)).toBe('2');
  });

  it('is a no-op once the store matches the latest schema', () => {
    const storage = memoryStorage({ [SCHEMA_KEY]: '2' });
    const report = runMigrations(storage);
    expect(report).toMatchObject({ from: 2, to: 2, applied: [], status: 'current' });
    expect(storage.raw.size).toBe(1);
  });

  it('ignores the legacy app version key', () => {
    const storage = memoryStorage({
      'screener.appVersion': '0.2.0',
      [SCHEMA_KEY]: '2',
    });
    const report = runMigrations(storage);
    expect(report).toMatchObject({ from: 2, to: 2, applied: [], status: 'current' });
    expect(storage.getItem('screener.appVersion')).toBe('0.2.0');
  });

  it('moves Binance spot data and per-venue thresholds from the 0.3.0 schema', () => {
    const storage = legacyProfile();

    const report = runMigrations(storage);
    expect(report).toMatchObject({ from: 0, to: 2, applied: [1, 2], status: 'upgraded' });
    expect(storage.getItem(SCHEMA_KEY)).toBe('2');

    const settings = storage.json<{ minVolumeByVenue: Record<string, number>; minVolume?: unknown }>(
      'screener.settings',
    );
    expect(settings.minVolume).toBeUndefined();
    for (const venue of VENUE_IDS) expect(settings.minVolumeByVenue[venue]).toBe(5_000_000);

    const favorites = storage.json<{ lists: Array<{ items: string[] }> }>('screener.favorites.v2');
    expect(favorites.lists[0]!.items).toEqual(['binance_spot:spot:BTCUSDT']);

    const orderflow = storage.json<{
      venues: string[];
      symbols: Record<string, { venues: string[]; grouping: number }>;
    }>('screener.orderflow.v2');
    expect(orderflow.venues).toEqual(['binance_spot:spot', 'okx:perp']);
    expect(orderflow.symbols['BINANCE.SPOT:BTCUSDT']!.venues).toEqual(['binance_spot:spot']);
    expect(orderflow.symbols['BINANCE:BTCUSDT']).toBeUndefined();

    const rules = storage.json<Array<{ target: { venue: string; velaSymbol: string } }>>(
      'screener.alerts.rules.v1',
    );
    expect(rules[0]!.target).toMatchObject({
      venue: 'binance_spot',
      velaSymbol: 'BINANCE.SPOT:BTCUSDT',
    });

    const tabs = storage.json<Array<{ symbol: string; altSymbol: string }>>('screener.tabs');
    expect(tabs[0]).toMatchObject({
      symbol: 'BINANCE.SPOT:BTCUSDT',
      altSymbol: 'BINANCE:BTCUSDT.P',
    });

    const layouts = storage.json<{
      items: Array<{
        symbol: string;
        altSymbol: string;
        state: { charts: Array<{ symbol: string }> };
      }>;
    }>('screener.layouts.v1');
    expect(layouts.items[0]!.symbol).toBe('BINANCE.SPOT:BTCUSDT');
    expect(layouts.items[0]!.altSymbol).toBe('BINANCE:ETHUSDT.P');
    expect(layouts.items[0]!.state.charts[0]!.symbol).toBe('BINANCE.SPOT:BTCUSDT');

    const workspace = storage.json<{
      charts: Array<{ symbol: string; ext: { 'screener.scale': { symbol: string } } }>;
    }>('screener-v2:ws:main');
    expect(workspace.charts[0]!.symbol).toBe('BINANCE.SPOT:BTCUSDT');
    expect(workspace.charts[0]!.ext['screener.scale'].symbol).toBe('BINANCE.SPOT:BTCUSDT');

    const log = storage.json<{
      events: Array<{ id: string; venue?: string; velaSymbol?: string }>;
    }>('screener.alerts.log.v1');
    expect(log.events[0]).toMatchObject({
      id: 'evt-spot',
      venue: 'binance_spot',
      velaSymbol: 'BINANCE.SPOT:BTCUSDT',
    });
    expect(log.events[1]).toMatchObject({
      id: 'evt-okx',
      venue: 'okx',
      velaSymbol: 'OKX:BTC-USDT-SWAP',
    });
  });

  it('leaves current-schema data alone when the revision is re-run', () => {
    // Dev builds that ran the spot split under the old app-version key are on
    // schema 0 with current data; the step must be a no-op for them.
    const storage = memoryStorage({
      [SCHEMA_KEY]: '0',
      'screener.settings': JSON.stringify({
        minVolumeByVenue: Object.fromEntries(VENUE_IDS.map((venue) => [venue, 1_000_000])),
        topN: 100,
        scanTimeframe: '15',
        scanBars: 500,
        refreshSeconds: 5,
        defaultLayout: '1',
      }),
      'screener.favorites.v2': JSON.stringify({
        version: 2,
        activeListId: 'default',
        lists: [{ id: 'default', name: 'Default', items: ['binance_spot:spot:BTCUSDT'] }],
      }),
      'screener.orderflow.v2': JSON.stringify({
        version: 1,
        tab: 'book',
        venues: ['binance_spot:spot', 'binance:perp'],
        symbols: { 'BINANCE.SPOT:BTCUSDT': { venues: ['binance_spot:spot'], grouping: 10 } },
      }),
      'screener.tabs': JSON.stringify([
        { id: 'main', symbol: 'BINANCE.SPOT:BTCUSDT', altSymbol: 'BINANCE:ETHUSDT.P' },
      ]),
      'screener-v2:ws:main': JSON.stringify({
        version: 1,
        layout: '1',
        charts: [
          {
            id: 'main',
            provider: 'binance.spot',
            symbol: 'BINANCE.SPOT:BTCUSDT',
            ext: {
              'screener.scale': {
                symbol: 'BINANCE.SPOT:BTCUSDT',
                timeframe: '15',
                bars: 300,
              },
            },
          },
        ],
      }),
    });
    const keys = [...storage.raw.keys()].filter((key) => key !== SCHEMA_KEY);
    const before = new Map(keys.map((key) => [key, storage.getItem(key)]));

    const report = runMigrations(storage);
    expect(report).toMatchObject({ from: 0, to: 2, applied: [1, 2], status: 'upgraded' });
    for (const key of keys) expect(storage.getItem(key)).toBe(before.get(key));
    expect(storage.getItem(SCHEMA_KEY)).toBe('2');
  });

  it('never rewrites a store from a newer schema', () => {
    const storage = memoryStorage({
      [SCHEMA_KEY]: '3',
      'screener.settings': JSON.stringify({ minVolume: 5_000_000 }),
    });
    const report = runMigrations(storage);
    expect(report).toMatchObject({ from: 3, to: 3, applied: [], status: 'newer' });
    expect(storage.json<{ minVolume: number }>('screener.settings').minVolume).toBe(5_000_000);
    expect(storage.getItem(SCHEMA_KEY)).toBe('3');
  });

  it('reads a malformed schema as revision 0', () => {
    const storage = memoryStorage({
      [SCHEMA_KEY]: 'nope',
      'screener.tabs': JSON.stringify([{ id: 'main', symbol: 'BINANCE:BTCUSDT' }]),
    });
    const report = runMigrations(storage);
    expect(report).toMatchObject({ from: 0, to: 2, status: 'upgraded' });
    expect(storage.json<Array<{ symbol: string }>>('screener.tabs')[0]!.symbol).toBe(
      'BINANCE.SPOT:BTCUSDT',
    );
    expect(storage.getItem(SCHEMA_KEY)).toBe('2');
  });

  it('stops a failing run at the last completed revision', () => {
    const storage = memoryStorage();
    const report = runMigrations(storage, {
      steps: [
        { schema: 1, run: (target) => target.setItem('first', 'ok') },
        {
          schema: 2,
          run: () => {
            throw new Error('boom');
          },
        },
      ],
    });
    expect(report).toMatchObject({
      status: 'failed',
      to: 1,
      applied: [1],
      error: 'boom',
    });
    expect(storage.getItem(SCHEMA_KEY)).toBe('1');
    expect(storage.getItem('first')).toBe('ok');
  });

  it('rolls a failing migration back', () => {
    const storage = memoryStorage({
      'screener.favorites.v2': JSON.stringify({ version: 2, activeListId: 'a', lists: [] }),
    });
    const before = storage.getItem('screener.favorites.v2');
    const report = runMigrations(storage, {
      steps: [
        {
          schema: 1,
          run: (target) => {
            target.setItem('screener.settings', '{"minVolume":1}');
            target.removeItem('screener.favorites.v2');
            throw new Error('boom');
          },
        },
      ],
    });
    expect(report).toMatchObject({ status: 'failed', to: 0, applied: [], error: 'boom' });
    expect(storage.getItem('screener.settings')).toBeNull();
    expect(storage.getItem('screener.favorites.v2')).toBe(before);
    expect(storage.getItem(SCHEMA_KEY)).toBeNull();
  });

  it('leaves malformed JSON alone and still finishes', () => {
    const storage = memoryStorage({
      'screener.settings': '{not json',
      'screener.tabs': JSON.stringify([{ id: 'main', symbol: 'BINANCE:BTCUSDT' }]),
    });
    const report = runMigrations(storage);
    expect(report.status).toBe('upgraded');
    expect(storage.getItem('screener.settings')).toBe('{not json');
    expect(storage.json<Array<{ symbol: string }>>('screener.tabs')[0]!.symbol).toBe(
      'BINANCE.SPOT:BTCUSDT',
    );
  });
});

const TEMPLATES_KEY = 'screener.settingsTemplates.v1';

type ScopeEntries = Record<string, Array<{ id: string; name: string; payload: unknown; updatedAt: number }>>;

function templates(scope: string, entries: ScopeEntries[string]) {
  return JSON.stringify({ version: 1, items: { [scope]: entries } });
}

function entry(name: string, inputs: Record<string, number>) {
  return { id: `tpl-${name}`, name, payload: { inputs }, updatedAt: 1 };
}

function scopeOf(hash: string): string {
  return `indicator:script:${hash}`;
}

function workspace(scripts: Array<{ id: string; script: string }>) {
  return JSON.stringify({
    version: 1,
    layout: '1',
    charts: [{ id: 'c1', ext: { 'screener.scripts': scripts } }],
  });
}

function library(id: string, source: string) {
  return JSON.stringify({
    version: 1,
    items: [{ id, name: 'Saved', source, createdAt: 1, updatedAt: 2, version: 1 }],
  });
}

function scoped(storage: ReturnType<typeof memoryStorage>, scope: string) {
  return storage.json<{ items: ScopeEntries }>(TEMPLATES_KEY).items[scope] ?? [];
}

describe('saved indicator templates migration', () => {
  it('copies a stale workspace source hash onto the saved Library id', () => {
    // Real case: the Library source moved on, the chart snapshot still has the
    // source the template was saved under.
    const oldHash = templateSourceHash('old source');
    const storage = memoryStorage({
      [TEMPLATES_KEY]: templates(scopeOf(oldHash), [entry('1', { len: 55 })]),
      'screener.indicators.v1': library('lib1', 'current source'),
      'screener-v2:ws:main': workspace([
        { id: 'saved-lib1:mx9h9vl4-3', script: 'old source' },
      ]),
    });

    const report = runMigrations(storage, { steps: [savedTemplatesMigration] });
    expect(report).toMatchObject({ to: 2, applied: [2], status: 'upgraded' });
    expect(scoped(storage, 'indicator:saved:lib1')).toEqual([entry('1', { len: 55 })]);
    expect(scoped(storage, scopeOf(oldHash))).toHaveLength(1);
  });

  it('uses the Library item source when no chart carries the script', () => {
    const hash = templateSourceHash('library source');
    const storage = memoryStorage({
      [TEMPLATES_KEY]: templates(scopeOf(hash), [entry('Fast', { len: 9 })]),
      'screener.indicators.v1': library('lib1', 'library source'),
    });

    savedTemplatesMigration.run(storage);
    expect(scoped(storage, 'indicator:saved:lib1')).toEqual([entry('Fast', { len: 9 })]);
  });

  it('reads handles inside saved layout state', () => {
    const hash = templateSourceHash('layout source');
    const storage = memoryStorage({
      [TEMPLATES_KEY]: templates(scopeOf(hash), [entry('Aggressive', { len: 21 })]),
      'screener.layouts.v1': JSON.stringify({
        version: 1,
        items: [
          {
            id: 'l1',
            name: 'Saved layout',
            state: {
              version: 1,
              charts: [
                {
                  id: 'c1',
                  ext: {
                    'screener.scripts': [{ id: 'saved-lib2', script: 'layout source' }],
                  },
                },
              ],
            },
          },
        ],
      }),
    });

    savedTemplatesMigration.run(storage);
    expect(scoped(storage, 'indicator:saved:lib2')).toEqual([entry('Aggressive', { len: 21 })]);
  });

  it('fans one hash out to every saved Library id that shares the source', () => {
    const hash = templateSourceHash('shared source');
    const storage = memoryStorage({
      [TEMPLATES_KEY]: templates(scopeOf(hash), [entry('Tight', { len: 7 })]),
      'screener-v2:ws:main': workspace([
        { id: 'saved-lib1:a', script: 'shared source' },
        { id: 'saved-lib2:b', script: 'shared source' },
      ]),
    });

    savedTemplatesMigration.run(storage);
    expect(scoped(storage, 'indicator:saved:lib1')).toEqual([entry('Tight', { len: 7 })]);
    expect(scoped(storage, 'indicator:saved:lib2')).toEqual([entry('Tight', { len: 7 })]);
  });

  it('merges by name without clobbering an existing target template', () => {
    const hash = templateSourceHash('merge source');
    const storage = memoryStorage({
      [TEMPLATES_KEY]: JSON.stringify({
        version: 1,
        items: {
          'indicator:saved:lib1': [entry('Default', { len: 5 })],
          [scopeOf(hash)]: [entry('default', { len: 99 }), entry('Scalp', { len: 3 })],
        },
      }),
      'screener-v2:ws:main': workspace([{ id: 'saved-lib1:a', script: 'merge source' }]),
    });

    savedTemplatesMigration.run(storage);
    expect(scoped(storage, 'indicator:saved:lib1')).toEqual([
      entry('Default', { len: 5 }),
      entry('Scalp', { len: 3 }),
    ]);
  });

  it('adds nothing on a second run', () => {
    const hash = templateSourceHash('idempotent source');
    const storage = memoryStorage({
      [TEMPLATES_KEY]: templates(scopeOf(hash), [entry('One', { len: 1 })]),
      'screener-v2:ws:main': workspace([{ id: 'saved-lib1:a', script: 'idempotent source' }]),
    });

    savedTemplatesMigration.run(storage);
    const once = storage.getItem(TEMPLATES_KEY);
    savedTemplatesMigration.run(storage);
    expect(storage.getItem(TEMPLATES_KEY)).toBe(once);
  });

  it('skips malformed workspace and library JSON', () => {
    const hash = templateSourceHash('orphan source');
    const document = templates(scopeOf(hash), [entry('One', { len: 1 })]);
    const storage = memoryStorage({
      [TEMPLATES_KEY]: document,
      'screener.indicators.v1': '{not json',
      'screener-v2:ws:broken': '{not json',
    });

    expect(() => savedTemplatesMigration.run(storage)).not.toThrow();
    expect(storage.getItem(TEMPLATES_KEY)).toBe(document);
  });
});
