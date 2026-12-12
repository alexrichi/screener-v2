import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

interface SavedWindow {
  id: string;
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized: boolean;
}

const {
  fitBounds,
  fitWindowsState,
  readWindowState,
  readWindowsState,
  writeWindowsState,
} = require('../electron/window-state.cjs') as {
  fitBounds: (
    state: { x: number; y: number; width: number; height: number; maximized?: boolean } | null,
    displays: Array<{ workArea?: { x: number; y: number; width: number; height: number } }>,
  ) => { x?: number; y?: number; width: number; height: number; maximized: boolean };
  fitWindowsState: (
    state: { version: number; windows: SavedWindow[] } | null,
    displays: Array<{ workArea?: { x: number; y: number; width: number; height: number } }>,
  ) => SavedWindow[];
  readWindowState: (
    file: string,
  ) => { x: number; y: number; width: number; height: number; maximized: boolean } | null;
  readWindowsState: (
    file: string,
    legacyFile?: string,
  ) => { version: number; windows: SavedWindow[] } | null;
  writeWindowsState: (
    file: string,
    list: Array<Record<string, unknown> | null>,
  ) => void;
};

const display = { workArea: { x: 0, y: 0, width: 1920, height: 1080 } };

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'screener-window-'));
}

describe('window geometry restore', () => {
  it('keeps saved bounds that still land on a connected display', () => {
    expect(fitBounds({ x: 100, y: 80, width: 1280, height: 800, maximized: true }, [display])).toEqual(
      { x: 100, y: 80, width: 1280, height: 800, maximized: true },
    );
  });

  it('falls back to the default size when the monitor is gone', () => {
    expect(
      fitBounds({ x: -4000, y: -3000, width: 1280, height: 800, maximized: true }, [display]),
    ).toEqual({ width: 1440, height: 900, maximized: true });
  });

  it('clamps a saved window to the display it lands on', () => {
    expect(
      fitBounds({ x: 100, y: 100, width: 3000, height: 2000 }, [display]),
    ).toEqual({ x: 100, y: 100, width: 1920, height: 1080, maximized: false });
    expect(
      fitBounds({ x: 100, y: -500, width: 1280, height: 800 }, [display]),
    ).toEqual({ x: 100, y: 0, width: 1280, height: 800, maximized: false });
    expect(
      fitBounds({ x: 1900, y: 100, width: 1280, height: 800 }, [display]),
    ).toEqual({ x: 1840, y: 100, width: 1280, height: 800, maximized: false });
  });

  it('clamps the default size to a smaller primary display', () => {
    const small = { workArea: { x: 0, y: 0, width: 1366, height: 768 } };
    expect(fitBounds(null, [small])).toEqual({
      width: 1366,
      height: 768,
      maximized: false,
    });
  });

  it('never restores a window below the app minimum', () => {
    expect(fitBounds({ x: 10, y: 10, width: 300, height: 200 }, [display])).toEqual({
      x: 10,
      y: 10,
      width: 960,
      height: 600,
      maximized: false,
    });
  });

  it('round-trips a geometry through the file and rejects a broken one', () => {
    const dir = tempDir();
    const file = join(dir, 'window.json');
    writeFileSync(file, JSON.stringify({ x: 10, y: 20, width: 1280, height: 800, maximized: true }));
    expect(readWindowState(file)).toEqual({
      x: 10,
      y: 20,
      width: 1280,
      height: 800,
      maximized: true,
    });
    writeFileSync(file, JSON.stringify({ x: 10, y: 20, width: 100, height: 100 }));
    expect(readWindowState(file)).toBeNull();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('multi-window state', () => {
  it('round-trips a window list and drops malformed or duplicate entries', () => {
    const dir = tempDir();
    const file = join(dir, 'windows.json');
    writeWindowsState(file, [
      { id: 'main', x: 100, y: 80, width: 1280, height: 800, maximized: true },
      { id: 'w1', x: 200, y: 120, width: 1024, height: 720, maximized: false },
      { id: 'w1', x: 0, y: 0, width: 1024, height: 720, maximized: false },
      { id: '', x: 0, y: 0, width: 1024, height: 720, maximized: false },
      { id: 'broken', x: 'nope', y: 0, width: 1024, height: 720 },
      null,
    ]);
    expect(readWindowsState(file)).toEqual({
      version: 1,
      windows: [
        { id: 'main', x: 100, y: 80, width: 1280, height: 800, maximized: true },
        { id: 'w1', x: 200, y: 120, width: 1024, height: 720, maximized: false },
      ],
    });
    rmSync(dir, { recursive: true, force: true });
  });

  it('seeds the main window from the old window.json when the list is missing', () => {
    const dir = tempDir();
    const windowsFile = join(dir, 'windows.json');
    const legacyFile = join(dir, 'window.json');
    writeFileSync(
      legacyFile,
      JSON.stringify({ x: 10, y: 20, width: 1280, height: 800, maximized: true }),
    );
    expect(readWindowsState(windowsFile, legacyFile)).toEqual({
      version: 1,
      windows: [{ id: 'main', x: 10, y: 20, width: 1280, height: 800, maximized: true }],
    });
    rmSync(dir, { recursive: true, force: true });
  });

  it('returns null for a missing, empty or malformed list', () => {
    const dir = tempDir();
    const file = join(dir, 'windows.json');
    expect(readWindowsState(file)).toBeNull();
    writeFileSync(file, '{"version":1,"windows":[]}');
    expect(readWindowsState(file)).toBeNull();
    writeFileSync(file, 'not json');
    expect(readWindowsState(file)).toBeNull();
    rmSync(dir, { recursive: true, force: true });
  });

  it('clamps every saved window with fitBounds before restore', () => {
    expect(
      fitWindowsState(
        {
          version: 1,
          windows: [
            { id: 'main', x: 100, y: 100, width: 3000, height: 2000, maximized: false },
            { id: 'w1', x: -4000, y: -3000, width: 1280, height: 800, maximized: true },
          ],
        },
        [display],
      ),
    ).toEqual([
      { id: 'main', x: 100, y: 100, width: 1920, height: 1080, maximized: false },
      { id: 'w1', width: 1440, height: 900, maximized: true },
    ]);
    expect(fitWindowsState(null, [display])).toEqual([]);
  });
});
