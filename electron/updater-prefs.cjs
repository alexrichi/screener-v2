const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = Object.freeze({ autoCheck: true, installOnQuit: false });

/** Only booleans are accepted; anything missing or mistyped falls back per field. */
function normalizeUpdaterPrefs(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    autoCheck: typeof source.autoCheck === 'boolean' ? source.autoCheck : DEFAULTS.autoCheck,
    installOnQuit:
      typeof source.installOnQuit === 'boolean' ? source.installOnQuit : DEFAULTS.installOnQuit,
  };
}

/** A missing, partial or malformed file reads as the defaults; never throws. */
function readUpdaterPrefs(file) {
  try {
    return normalizeUpdaterPrefs(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return { ...DEFAULTS };
  }
}

/** Write through a temp file so a crash mid-write cannot leave a half JSON. */
function writeUpdaterPrefs(file, prefs) {
  const normalized = normalizeUpdaterPrefs(prefs);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(normalized));
    fs.renameSync(temp, file);
  } catch (error) {
    /* updater prefs are a convenience; a read-only profile must not break the app */
    console.error('[updater] could not save prefs:', error instanceof Error ? error.message : error);
  }
  return normalized;
}

module.exports = { DEFAULTS, normalizeUpdaterPrefs, readUpdaterPrefs, writeUpdaterPrefs };
