const fs = require('node:fs');
const path = require('node:path');

const WINDOWS_VERSION = 1;
const DEFAULT_WIDTH = 1440;
const DEFAULT_HEIGHT = 900;
const MIN_WIDTH = 960;
const MIN_HEIGHT = 600;
/** A restored window must leave at least this much of itself on one display. */
const MIN_VISIBLE = 80;

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Read a saved geometry; a malformed or undersized file is ignored. */
function readWindowState(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    const { x, y, width, height, maximized } = parsed;
    if (!isNumber(x) || !isNumber(y) || !isNumber(width) || !isNumber(height)) return null;
    if (width < MIN_WIDTH || height < MIN_HEIGHT) return null;
    return {
      x: Math.round(x),
      y: Math.round(y),
      width: Math.round(width),
      height: Math.round(height),
      maximized: maximized === true,
    };
  } catch {
    return null;
  }
}

/** A display's usable rectangle, or null when the record is incomplete. */
function workAreaOf(display) {
  const area = display && (display.workArea ?? display.bounds);
  if (
    !area ||
    !isNumber(area.x) ||
    !isNumber(area.y) ||
    !isNumber(area.width) ||
    !isNumber(area.height) ||
    area.width <= 0 ||
    area.height <= 0
  ) {
    return null;
  }
  return area;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/** The default size, clamped to the first display when it is smaller. */
function defaultBounds(displays, maximized) {
  const area = (displays ?? []).map(workAreaOf).find(Boolean) ?? null;
  return {
    width: area ? Math.max(1, Math.min(DEFAULT_WIDTH, Math.round(area.width))) : DEFAULT_WIDTH,
    height: area ? Math.max(1, Math.min(DEFAULT_HEIGHT, Math.round(area.height))) : DEFAULT_HEIGHT,
    maximized: maximized === true,
  };
}

/** Keep a saved geometry only when it still lands on a connected display. */
function fitBounds(state, displays) {
  if (!state) return defaultBounds(displays, false);

  const maximized = state.maximized === true;
  const saved = {
    x: Math.round(state.x),
    y: Math.round(state.y),
    width: Math.max(MIN_WIDTH, Math.round(state.width)),
    height: Math.max(MIN_HEIGHT, Math.round(state.height)),
  };

  // The display holding most of the saved window owns its clamped bounds.
  let area = null;
  let overlap = 0;
  for (const display of displays ?? []) {
    const work = workAreaOf(display);
    if (!work) continue;
    const width =
      Math.min(saved.x + saved.width, work.x + work.width) - Math.max(saved.x, work.x);
    const height =
      Math.min(saved.y + saved.height, work.y + work.height) - Math.max(saved.y, work.y);
    if (width <= 0 || height <= 0) continue;
    if (width * height > overlap) {
      overlap = width * height;
      area = work;
    }
  }
  if (!area) {
    return defaultBounds(displays, maximized);
  }

  const width = Math.max(1, Math.min(saved.width, Math.round(area.width)));
  const height = Math.max(1, Math.min(saved.height, Math.round(area.height)));
  return {
    x: Math.round(clamp(saved.x, area.x - width + MIN_VISIBLE, area.x + area.width - MIN_VISIBLE)),
    y: Math.round(clamp(saved.y, area.y, area.y + area.height - MIN_VISIBLE)),
    width,
    height,
    maximized,
  };
}

/** The geometry to persist: the normal bounds while maximized, else the live ones. */
function captureWindowState(win) {
  try {
    const maximized = win.isMaximized();
    const bounds = maximized ? win.getNormalBounds() : win.getBounds();
    return { ...bounds, maximized };
  } catch {
    return null;
  }
}

/** One persisted window: an app id plus its geometry. */
function normalizeWindowEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.id !== 'string' || entry.id.length === 0) return null;
  const { x, y, width, height } = entry;
  if (!isNumber(x) || !isNumber(y) || !isNumber(width) || !isNumber(height)) return null;
  return {
    id: entry.id,
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    maximized: entry.maximized === true,
  };
}

/** Drop malformed and duplicate entries from a raw file document. */
function parseWindowsState(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.windows)) return null;
    const seen = new Set();
    const windows = [];
    for (const raw of parsed.windows) {
      const entry = normalizeWindowEntry(raw);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      windows.push(entry);
    }
    return windows.length ? { version: WINDOWS_VERSION, windows } : null;
  } catch {
    return null;
  }
}

/**
 * Read the multi-window list. When `windows.json` is missing or empty, the
 * legacy single-window `window.json` seeds the `main` entry so an update keeps
 * the existing geometry.
 */
function readWindowsState(file, legacyFile) {
  const current = parseWindowsState(file);
  if (current) return current;
  if (!legacyFile) return null;
  const legacy = readWindowState(legacyFile);
  if (!legacy) return null;
  return { version: WINDOWS_VERSION, windows: [{ id: 'main', ...legacy }] };
}

function writeWindowsState(file, list) {
  const seen = new Set();
  const windows = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const entry = normalizeWindowEntry(raw);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    windows.push(entry);
  }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ version: WINDOWS_VERSION, windows }));
  } catch {
    /* window geometry is a convenience; never fail a close over it */
  }
}

/** Clamp every saved window to the connected displays before it is created. */
function fitWindowsState(state, displays) {
  if (!state) return [];
  return state.windows.map((entry) => ({ id: entry.id, ...fitBounds(entry, displays) }));
}

module.exports = {
  captureWindowState,
  fitBounds,
  fitWindowsState,
  readWindowState,
  readWindowsState,
  writeWindowsState,
};
