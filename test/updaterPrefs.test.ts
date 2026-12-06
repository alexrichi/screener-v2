import { createRequire } from 'node:module';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { DEFAULTS, normalizeUpdaterPrefs, readUpdaterPrefs, writeUpdaterPrefs } = require(
  '../electron/updater-prefs.cjs',
) as {
  DEFAULTS: { autoCheck: boolean; installOnQuit: boolean };
  normalizeUpdaterPrefs: (value: unknown) => { autoCheck: boolean; installOnQuit: boolean };
  readUpdaterPrefs: (file: string) => { autoCheck: boolean; installOnQuit: boolean };
  writeUpdaterPrefs: (
    file: string,
    prefs: unknown,
  ) => { autoCheck: boolean; installOnQuit: boolean };
};

describe('updater preferences', () => {
  it('defaults missing and malformed values per field', () => {
    expect(DEFAULTS).toEqual({ autoCheck: true, installOnQuit: false });
    expect(normalizeUpdaterPrefs(undefined)).toEqual({ autoCheck: true, installOnQuit: false });
    expect(normalizeUpdaterPrefs({ autoCheck: false })).toEqual({
      autoCheck: false,
      installOnQuit: false,
    });
    expect(normalizeUpdaterPrefs({ autoCheck: 'yes', installOnQuit: 1 })).toEqual({
      autoCheck: true,
      installOnQuit: false,
    });
    expect(normalizeUpdaterPrefs({ autoCheck: false, installOnQuit: true })).toEqual({
      autoCheck: false,
      installOnQuit: true,
    });
  });

  describe('file', () => {
    let dir: string;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'screener-updater-'));
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    it('reads defaults for a missing or malformed file', () => {
      const file = join(dir, 'updater.json');
      expect(readUpdaterPrefs(file)).toEqual(DEFAULTS);

      writeFileSync(file, '{not json');
      expect(readUpdaterPrefs(file)).toEqual(DEFAULTS);

      writeFileSync(file, JSON.stringify({ autoCheck: 'no' }));
      expect(readUpdaterPrefs(file)).toEqual(DEFAULTS);
    });

    it('writes through a temp file and reads back', () => {
      const folder = join(dir, 'nested');
      const file = join(folder, 'updater.json');
      const saved = { autoCheck: false, installOnQuit: true };

      expect(writeUpdaterPrefs(file, saved)).toEqual(saved);
      expect(readUpdaterPrefs(file)).toEqual(saved);
      expect(readdirSync(folder)).toEqual(['updater.json']);
    });
  });
});
