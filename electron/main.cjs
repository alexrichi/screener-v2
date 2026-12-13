const { app, BrowserWindow, dialog, globalShortcut, Menu, ipcMain, screen, session, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {
  captureWindowState,
  fitBounds,
  fitWindowsState,
  readWindowsState,
  writeWindowsState,
} = require('./window-state.cjs');
const { isAllowedExternalUrl } = require('./external-links.cjs');

const SIDECAR_PORT = 8787;
const SMOKE = process.argv.includes('--smoke');
const TITLEBAR_HEIGHT = 36;
const TITLEBAR_COLORS = {
  dark: { color: '#030712', symbolColor: '#f3f4f6' },
  light: { color: '#f8fafc', symbolColor: '#0f172a' },
};

// Charts keep running while another window covers them. Chromium's occlusion
// tracking and background throttling can leave a revealed window's renderer
// paused: the window is focused, but its content ignores pointer input until the
// app restarts. A trading workspace always wants live charts, so opt out.
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const MAIN_ID = 'main';
/** Live browser windows by app id. */
const windows = new Map();
/** webContents id -> app window id. */
const windowIds = new Map();
/** Ids handed out by `screener:reserve-window` and not opened yet. */
const pendingWindows = new Set();
/**
 * Upper bound on the app windows, main included; reservations count until the
 * window opens. Each window runs live charts, so the cap is a memory/GPU guard,
 * not an Electron limit.
 */
const MAX_WINDOWS = 10;

let sidecar = null;
let ownsSidecar = false;
let staticServer = null;
let mainWindow = null;
let sidecarStderr = '';
let updateStatus = { state: 'idle', available: false };
let installUpdate = null;
let updaterController = null;
let updaterModule = null;
let isQuitting = false;
/** Bundled UI origin: the dev URL or the static server. */
let appOrigin = null;
let windowsStateFile = null;
let windowList = [];

// Stands in for updater.cjs when the bundle has not been built yet (plain
// `electron .` without the assets step); the packaged app always ships it.
const FALLBACK_UPDATE_PREFS = { autoCheck: true, installOnQuit: false };

function loadUpdaterModule() {
  if (updaterModule) return updaterModule;
  try {
    updaterModule = require('./updater.cjs');
  } catch (error) {
    console.error('[updater] failed to load:', error);
  }
  return updaterModule;
}

function updatePrefsFile() {
  return path.join(app.getPath('userData'), 'updater.json');
}

/** The controller owns the file once it exists; before that, read it directly. */
function getUpdatePrefs() {
  if (updaterController) return updaterController.getPrefs();
  const updater = loadUpdaterModule();
  if (updater) return updater.readUpdaterPrefs(updatePrefsFile());
  return { ...FALLBACK_UPDATE_PREFS };
}

function setUpdatePrefs(patch) {
  if (updaterController) return updaterController.setPrefs(patch);
  const updater = loadUpdaterModule();
  if (!updater) return { ...FALLBACK_UPDATE_PREFS };
  const file = updatePrefsFile();
  const current = updater.readUpdaterPrefs(file);
  const merged = patch && typeof patch === 'object' ? { ...current, ...patch } : current;
  return updater.writeUpdaterPrefs(file, merged);
}

function publishUpdateStatus(status) {
  updateStatus = status;
  for (const win of windows.values()) {
    if (!win.isDestroyed()) win.webContents.send('screener:update-status', status);
  }
}

/** `YYYYMMDDHHMM` in UTC, the same stamp screener-1 prints. */
function buildMinute(date) {
  return date.toISOString().slice(0, 16).replace(/[-T:]/g, '');
}

// The packaged executable is rewritten on every pack, so its mtime is the build
// minute. `electron .` would report the downloaded Electron binary instead.
const BUILD_BUILT = (() => {
  if (process.defaultApp) return null;
  try {
    return buildMinute(fs.statSync(process.execPath).mtime);
  } catch {
    return null;
  }
})();

ipcMain.on('screener:build-built', (event) => {
  event.returnValue = BUILD_BUILT;
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
};

function pingSidecar() {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port: SIDECAR_PORT, path: '/health', timeout: 700 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForSidecar(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await pingSidecar()) return true;
    if (sidecar && sidecar.exitCode !== null) return false;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function ensureSidecar() {
  const running = await pingSidecar();
  if (running) {
    if (SMOKE) {
      // A reused sidecar carries the user's real alerts.json; smoke must not
      // arm real rules or write events into the profile. Modal dialogs hang
      // an unattended run, so the smoke result file speaks instead.
      console.error('[electron] smoke: a sidecar already listens on 8787');
      return false;
    }
    console.log('[electron] reusing the running sidecar on 8787');
    return true;
  }

  const script = app.isPackaged
    ? path.join(process.resourcesPath, 'sidecar.cjs')
    : path.join(__dirname, '..', 'dist-electron', 'sidecar.cjs');
  if (!fs.existsSync(script)) {
    if (!SMOKE) {
      dialog.showErrorBox(
        'Sidecar missing',
        `Build the sidecar first: npm run sidecar:build\n${script}`,
      );
    }
    return false;
  }

  // Alert rules and their event log live next to the AI config, outside the
  // repo. Smoke runs against a throwaway file so a packaged check never arms
  // the user's real rules or writes into their profile.
  const alertsFile = SMOKE
    ? path.join(app.getPath('temp'), 'screener-v2-smoke-alerts.json')
    : path.join(app.getPath('userData'), 'alerts.json');
  if (SMOKE) {
    try {
      fs.rmSync(alertsFile, { force: true });
    } catch {
      /* a stale temp file only means one extra warm-up fetch */
    }
  }

  sidecar = spawn(process.execPath, [script], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      SIDECAR_PORT: String(SIDECAR_PORT),
      // Keep the AI settings file next to the app's own state, not in the repo.
      AI_CONFIG_FILE: path.join(app.getPath('userData'), 'ai.json'),
      ALERTS_FILE: alertsFile,
    },
  });
  ownsSidecar = true;
  sidecar.stdout.on('data', (chunk) => console.log('[sidecar]', String(chunk).trim()));
  sidecar.stderr.on('data', (chunk) => {
    sidecarStderr += String(chunk);
    console.error('[sidecar]', String(chunk).trim());
  });
  sidecar.on('exit', (code) => {
    console.log('[electron] sidecar exited', code);
    sidecar = null;
    ownsSidecar = false;
  });

  const ready = await waitForSidecar(20_000);
  if (!ready && !SMOKE) {
    dialog.showErrorBox(
      'Sidecar did not start',
      sidecarStderr.slice(-2000) || 'Check the sidecar bundle and port 8787.',
    );
  }
  return ready;
}

function stopSidecar() {
  if (!sidecar || !ownsSidecar) return;
  try {
    sidecar.kill();
  } catch {
    /* already gone */
  }
  sidecar = null;
  ownsSidecar = false;
}

function startStaticServer() {
  const root = path.join(app.getAppPath(), 'dist');
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(url.pathname);
      const relative = path.normalize(pathname).replace(/^([/\\])+/, '');
      const file = path.resolve(root, relative || 'index.html');
      if (!file.startsWith(root + path.sep) && file !== path.join(root, 'index.html')) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      fs.readFile(file, (error, body) => {
        if (error) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }
        res.writeHead(200, {
          'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
          'cache-control': file.endsWith('index.html') ? 'no-store' : 'public, max-age=3600',
        });
        res.end(body);
      });
    });

    // A STABLE origin keeps localStorage (tabs, library, workspace) across launches.
    const wanted = Number(process.env.APP_PORT || 51789);
    const listen = (port) => {
      const onError = (error) => {
        if (error.code === 'EADDRINUSE' && port !== 0) {
          server.removeListener('error', onError);
          console.warn(`[electron] app port ${port} busy, using a random port (state will not persist)`);
          listen(0);
          return;
        }
        reject(error);
      };
      server.once('error', onError);
      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', onError);
        staticServer = server;
        resolve(server.address().port);
      });
    };
    listen(wanted);
  });
}

async function writeSmokeResult(result) {
  const file = process.env.SMOKE_LOG || path.join(app.getPath('temp'), 'screener-v2-smoke.json');
  try {
    fs.writeFileSync(file, JSON.stringify(result, null, 2));
    console.log('[smoke]', file, JSON.stringify(result));
  } catch (error) {
    console.error('[smoke] could not write result', error);
  }
}

async function runSmoke() {
  let rows = 0;
  let error = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      rows = await mainWindow.webContents.executeJavaScript(
        'document.querySelectorAll("tbody tr").length',
      );
      error = null;
    } catch (cause) {
      error = String(cause);
    }
    if (rows > 0) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const result = {
    ok: rows > 0 && !error,
    rows,
    error,
    venues: [],
    titlebar: null,
    build: null,
    at: new Date().toISOString(),
  };
  try {
    result.titlebar = await mainWindow.webContents.executeJavaScript(`(() => {
      const header = document.querySelector('header');
      if (!header) return null;
      const style = getComputedStyle(header);
      return {
        bridge: Boolean(window.screenerWindow),
        header: header.className,
        paddingRight: style.paddingRight,
        appRegion: style.getPropertyValue('-webkit-app-region'),
      };
    })()`);
    if (!result.titlebar?.bridge) result.ok = false;
  } catch (cause) {
    error = String(cause);
    result.error = error;
    result.ok = false;
  }
  try {
    result.build = await mainWindow.webContents.executeJavaScript(
      'document.documentElement.dataset.buildVersion ?? null',
    );
    if (!result.build) result.ok = false;
  } catch (cause) {
    error = String(cause);
    result.error = error;
    result.ok = false;
  }
  try {
    const health = await fetch(`http://127.0.0.1:${SIDECAR_PORT}/health`).then((res) =>
      res.json(),
    );
    result.venues = Array.isArray(health.venues) ? health.venues : [];
  } catch {
    /* the table check already covers a dead sidecar */
  }
  try {
    result.updater = {
      available: updateStatus.available === true,
      state: updateStatus.state,
      prefs: getUpdatePrefs(),
    };
  } catch {
    result.updater = null;
  }
  await writeSmokeResult(result);
  stopSidecar();
  app.exit(result.ok ? 0 : 1);
}

function windowsStatePath() {
  return path.join(app.getPath('userData'), 'windows.json');
}

function legacyWindowStatePath() {
  return path.join(app.getPath('userData'), 'window.json');
}

/** Saved windows, clamped to the displays connected right now. */
function readWindowList() {
  const state = readWindowsState(windowsStatePath(), legacyWindowStatePath());
  if (!state) return [];
  return fitWindowsState(state, screen.getAllDisplays());
}

function saveWindowList() {
  if (SMOKE || !windowsStateFile) return;
  writeWindowsState(windowsStateFile, windowList);
}

function rememberWindow(id, state) {
  const entry = { id, ...state };
  const index = windowList.findIndex((item) => item.id === id);
  if (index === -1) windowList.push(entry);
  else windowList[index] = entry;
}

function forgetWindow(id) {
  windowList = windowList.filter((item) => item.id !== id);
}

/** The sender's window, but only when this process registered it. */
function windowForEvent(event) {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return null;
  const id = windowIds.get(event.sender.id);
  return id && windows.get(id) === win ? win : null;
}

function windowSummaries() {
  const list = [];
  for (const [id, win] of windows) {
    if (win.isDestroyed()) continue;
    list.push({ id, title: win.getTitle() });
  }
  return list;
}

function broadcastWindowsChanged(quitting = isQuitting) {
  const payload = { windows: windowSummaries(), quitting };
  for (const win of windows.values()) {
    if (!win.isDestroyed()) win.webContents.send('screener:windows-changed', payload);
  }
}

/** A new window opens a step down-right of the one that asked for it. */
function cascadeBounds(sender) {
  // A maximized sender reports the work area; cascade from its RESTORED size so
  // the source window stays visible (and clickable) behind the new one.
  const base = sender.getNormalBounds();
  return fitBounds(
    {
      x: base.x + 32,
      y: base.y + 32,
      width: base.width,
      height: base.height,
      maximized: false,
    },
    screen.getAllDisplays(),
  );
}

function registerWindowIpc() {
  ipcMain.on('screener:titlebar-theme', (event, theme) => {
    const win = windowForEvent(event);
    if (!win || typeof win.setTitleBarOverlay !== 'function') return;
    const palette = theme === 'light' ? TITLEBAR_COLORS.light : TITLEBAR_COLORS.dark;
    win.setTitleBarOverlay({ ...palette, height: TITLEBAR_HEIGHT });
  });

  ipcMain.handle('screener:pick-script', async (event) => {
    const win = windowForEvent(event);
    if (!win) return null;
    const result = await dialog.showOpenDialog(win, {
      title: 'Bring a script',
      properties: ['openFile'],
      filters: [
        { name: 'Pine Script', extensions: ['pine'] },
        { name: 'Text files', extensions: ['txt'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    try {
      const stat = await fs.promises.stat(filePath);
      if (stat.size > 5 * 1024 * 1024) {
        return { error: 'That script is larger than 5 MB.' };
      }
      return { name: path.basename(filePath), text: await fs.promises.readFile(filePath, 'utf8') };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.on('screener:window', (event, action) => {
    const win = windowForEvent(event);
    if (!win) return;
    switch (action) {
      case 'minimize':
        win.minimize();
        break;
      case 'toggle-maximize':
        if (win.isMaximized()) win.unmaximize();
        else win.maximize();
        break;
      case 'close':
        win.close();
        break;
      case 'quit':
        app.quit();
        break;
      default:
        break;
    }
  });

  ipcMain.on('screener:open-external', (event, raw) => {
    if (!windowForEvent(event)) return;
    if (isAllowedExternalUrl(raw)) void shell.openExternal(String(raw));
  });

  ipcMain.on('screener:window-id', (event) => {
    event.returnValue = windowIds.get(event.sender.id) ?? null;
  });

  ipcMain.handle('screener:reserve-window', (event) => {
    if (!windowForEvent(event)) return null;
    if (windows.size + pendingWindows.size >= MAX_WINDOWS) return null;
    const id = `w${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    pendingWindows.add(id);
    return id;
  });

  ipcMain.on('screener:open-window', (event, id) => {
    const sender = windowForEvent(event);
    if (!sender || typeof id !== 'string' || !pendingWindows.has(id)) return;
    pendingWindows.delete(id);
    void createWindow(id, cascadeBounds(sender))
      .then((win) => win.focus())
      .catch((error) => console.error('[electron] failed to open window', error));
  });

  ipcMain.on('screener:close-window', (event) => {
    windowForEvent(event)?.close();
  });

  ipcMain.handle('screener:list-windows', (event) => {
    if (!windowForEvent(event)) return [];
    return windowSummaries();
  });

  ipcMain.on('screener:focus-window', (event, id) => {
    if (!windowForEvent(event) || typeof id !== 'string') return;
    const win = windows.get(id);
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  // A new window reports its first painted workspace. The window that moved the
  // tab closes the source tab only after that, so the source workspace is never
  // destroyed while the new chart is still creating its GL context.
  ipcMain.on('screener:window-ready', (event) => {
    if (!windowForEvent(event)) return;
    const id = windowIds.get(event.sender.id);
    if (!id) return;
    for (const win of windows.values()) {
      if (!win.isDestroyed()) win.webContents.send('screener:window-ready', id);
    }
  });

  ipcMain.handle('screener:get-update-status', (event) => {
    if (!windowForEvent(event)) return { state: 'idle', available: false };
    return updateStatus;
  });

  ipcMain.handle('screener:get-update-prefs', (event) => {
    if (!windowForEvent(event)) return { ...FALLBACK_UPDATE_PREFS };
    return getUpdatePrefs();
  });

  ipcMain.handle('screener:set-update-prefs', (event, patch) => {
    if (!windowForEvent(event)) return { ...FALLBACK_UPDATE_PREFS };
    return setUpdatePrefs(patch);
  });

  ipcMain.handle('screener:check-updates', async (event) => {
    if (!windowForEvent(event)) {
      return { state: 'idle', available: false };
    }
    if (!updaterController) return updateStatus;
    return await updaterController.checkNow();
  });

  ipcMain.on('screener:install-update', (event) => {
    const win = windowForEvent(event);
    if (!win || !installUpdate) return;
    void installUpdate(win);
  });
}

async function createWindow(id, saved) {
  const state = saved ?? fitBounds(null, screen.getAllDisplays());
  const { maximized: restoreMaximized, id: _windowId, ...restoreBounds } = state;
  const useTitleBarOverlay = process.platform === 'win32';
  const windowIcon = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(__dirname, '..', 'build', 'icon.png');
  const win = new BrowserWindow({
    ...restoreBounds,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0b0f17',
    show: false,
    icon: fs.existsSync(windowIcon) ? windowIcon : undefined,
    ...(useTitleBarOverlay
      ? {
          titleBarStyle: 'hidden',
          titleBarOverlay: {
            ...TITLEBAR_COLORS.dark,
            height: TITLEBAR_HEIGHT,
          },
        }
      : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  windows.set(id, win);
  const contentsId = win.webContents.id;
  windowIds.set(contentsId, id);
  if (id === MAIN_ID) mainWindow = win;
  if (!SMOKE) {
    // Remember a window as soon as it exists, so a crash before its first
    // resize still restores it and its tabs next launch.
    const captured = captureWindowState(win);
    if (captured) {
      rememberWindow(id, captured);
      saveWindowList();
    }
  }

  win.once('ready-to-show', () => {
    if (restoreMaximized) win.maximize();
    win.show();
  });

  if (!SMOKE) {
    let stateTimer = null;
    const persistWindow = () => {
      if (win.isDestroyed()) return;
      const captured = captureWindowState(win);
      if (!captured) return;
      rememberWindow(id, captured);
      saveWindowList();
    };
    const scheduleWindowSave = () => {
      if (stateTimer !== null) clearTimeout(stateTimer);
      stateTimer = setTimeout(() => {
        stateTimer = null;
        persistWindow();
      }, 400);
    };
    for (const event of ['resize', 'move', 'maximize', 'unmaximize']) {
      win.on(event, scheduleWindowSave);
    }
    win.on('close', () => {
      if (stateTimer !== null) clearTimeout(stateTimer);
      stateTimer = null;
      persistWindow();
    });
  }

  win.on('closed', () => {
    windows.delete(id);
    if (windowIds.get(contentsId) === id) windowIds.delete(contentsId);
    if (id === MAIN_ID) mainWindow = null;
    if (isQuitting) return;
    if (id === MAIN_ID) {
      app.quit();
      return;
    }
    forgetWindow(id);
    saveWindowList();
    broadcastWindowsChanged(false);
    // The extra held the focus; hand it back to main so the remaining window
    // accepts pointer input without requiring a click (or a restart). Windows can
    // deny a background process's focus request, so raise main above the app that
    // currently has focus (a chat window, for example) with an always-on-top
    // pulse, then focus its webContents.
    const main = windows.get(MAIN_ID);
    if (main && !main.isDestroyed()) {
      if (main.isMinimized()) main.restore();
      main.show();
      main.setAlwaysOnTop(true);
      main.setAlwaysOnTop(false);
      main.moveTop();
      main.focus();
      main.webContents.focus();
    }
  });

  // A renderer that stops answering input must not leave the app stuck: reload
  // the main window (its tabs and workspaces restore from storage) and close a
  // hung extra. The grace period lets a genuinely busy long task finish first.
  let unresponsiveTimer = null;
  const clearUnresponsive = () => {
    if (unresponsiveTimer !== null) {
      clearTimeout(unresponsiveTimer);
      unresponsiveTimer = null;
    }
  };
  win.webContents.on('unresponsive', () => {
    if (isQuitting) return;
    console.warn(`[electron] window ${id} is unresponsive`);
    clearUnresponsive();
    unresponsiveTimer = setTimeout(() => {
      unresponsiveTimer = null;
      if (isQuitting || win.isDestroyed()) return;
      if (id === MAIN_ID) win.webContents.forcefullyCrashRenderer();
      else win.close();
    }, 5000);
  });
  win.webContents.on('responsive', clearUnresponsive);
  win.webContents.on('render-process-gone', (_event, details) => {
    if (isQuitting || win.isDestroyed() || details.reason === 'clean-exit') return;
    console.warn(`[electron] window ${id} renderer gone: ${details.reason}`);
    win.webContents.reload();
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const allowed = appOrigin || 'http://127.0.0.1:';
    if (!url.startsWith(allowed)) event.preventDefault();
  });
  win.webContents.on('console-message', (_event, _level, message) => {
    console.log('[renderer]', message);
  });
  // The renderer titles itself with its symbol and layout; menus read the shell's
  // snapshot, so a title change is a window-list change.
  win.webContents.on('page-title-updated', () => broadcastWindowsChanged());

  try {
    await win.loadURL(appOrigin);
  } catch (error) {
    // Do not leave a blank window holding a slot and a saved entry when the
    // page never loads; `closed` forgets the entry for an extra window.
    try {
      win.destroy();
    } catch {
      /* already gone */
    }
    throw error;
  }
  broadcastWindowsChanged();
  return win;
}
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const focused = [...windows.values()].find((win) => !win.isDestroyed() && win.isFocused());
    const target = windows.get(MAIN_ID) ?? focused ?? [...windows.values()].pop();
    if (!target || target.isDestroyed()) return;
    if (target.isMinimized()) target.restore();
    target.focus();
  });

  app.whenReady().then(async () => {
    registerWindowIpc();
    // A renderer that stops painting still leaves the shell responsive. This
    // global chord reloads the focused window from the main process, so it works
    // even when the renderer itself cannot process input.
    if (!SMOKE) {
      globalShortcut.register('CommandOrControl+Alt+R', () => {
        const win = BrowserWindow.getFocusedWindow() ?? mainWindow;
        if (win && !win.isDestroyed()) win.webContents.reload();
      });
    }
    Menu.setApplicationMenu(null);
    // The only origin is the bundled UI; dictation needs the microphone.
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
      callback(permission === 'media');
    });
    if (!(await ensureSidecar())) {
      if (SMOKE) {
        await writeSmokeResult({
          ok: false,
          rows: 0,
          error: 'sidecar unavailable: busy on 8787, missing bundle, or failed to start',
          venues: [],
          titlebar: null,
          build: null,
          at: new Date().toISOString(),
        });
        // app.exit skips 'before-quit'; a half-started child must not linger on 8787.
        stopSidecar();
        app.exit(1);
      } else {
        app.quit();
      }
      return;
    }

    windowsStateFile = windowsStatePath();
    windowList = SMOKE ? [] : readWindowList();
    const displays = screen.getAllDisplays();
    if (!app.isPackaged && process.env.ELECTRON_START_URL) {
      appOrigin = process.env.ELECTRON_START_URL;
    } else {
      appOrigin = `http://127.0.0.1:${await startStaticServer()}/`;
    }

    // Extras first so the main renderer sees every live id at boot.
    if (!SMOKE) {
      for (const entry of windowList.filter((item) => item.id !== MAIN_ID)) {
        try {
          await createWindow(entry.id, entry);
        } catch (error) {
          console.error('[electron] failed to restore window', entry.id, error);
          forgetWindow(entry.id);
          saveWindowList();
        }
      }
    }
    const mainEntry =
      (!SMOKE && windowList.find((item) => item.id === MAIN_ID)) ||
      fitBounds(null, displays);
    await createWindow(MAIN_ID, mainEntry);

    const updateFeed = path.join(process.resourcesPath, 'app-update.yml');
    if (app.isPackaged && fs.existsSync(updateFeed)) {
      try {
        const updater = loadUpdaterModule();
        updaterController = updater
          ? updater.initUpdater(mainWindow, publishUpdateStatus, {
              prefsFile: updatePrefsFile(),
            })
          : null;
      } catch (error) {
        console.error('[updater] failed to load:', error);
      }
      if (updaterController) {
        installUpdate = (win) => updaterController.install(win || mainWindow);
      }
    }
    // Smoke reads the updater state after it is initialized, so the result
    // proves the packaged feed gate and the default preferences.
    if (SMOKE) await runSmoke();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    stopSidecar();
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    updaterController?.dispose();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('activate', () => {
    if (windows.size === 0) {
      void createWindow(MAIN_ID, fitBounds(null, screen.getAllDisplays()));
    }
  });
  app.on('quit', () => {
    if (staticServer) staticServer.close();
  });
}
