const path = require('node:path');
const { autoUpdater } = require('electron-updater');
const { app, dialog } = require('electron');
const {
  readUpdaterPrefs,
  writeUpdaterPrefs,
} = require('./updater-prefs.cjs');

const START_DELAY = 10_000;
const CHECK_INTERVAL = 10 * 60 * 1000;

let availableVersion = null;
let prompting = false;
/** The last state this process published; `checkNow` returns it to the caller. */
let lastStatus = { state: 'idle' };

/**
 * The app never installs an update by itself. The title bar shows a button once
 * the download is ready; clicking it asks before restarting, because scan
 * results are session-only.
 */
async function installUpdate(mainWindow, installOnQuit = false) {
  if (prompting) return;
  prompting = true;
  try {
    const options = {
      type: 'info',
      buttons: ['Restart and update', 'Later'],
      defaultId: 0,
      cancelId: 1,
      title: 'Update ready',
      message: availableVersion
        ? `Screener ${availableVersion} is ready to install.`
        : 'The update is ready to install.',
      detail: installOnQuit
        ? 'Restarting closes the app. Scan results will be lost. The update also installs when you quit.'
        : 'Restarting closes the app. Scan results will be lost.',
    };
    const { response } =
      mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showMessageBox(mainWindow, options)
        : await dialog.showMessageBox(options);
    if (response === 0) {
      // Silent + force-run: the assisted NSIS installer only launches the app
      // after an update when both flags are set (installSection.nsh), so a
      // non-silent quitAndInstall() would stop at the finish page.
      autoUpdater.quitAndInstall(true, true);
    }
  } catch (error) {
    console.error('[updater] install failed:', error);
  } finally {
    prompting = false;
  }
}

function initUpdater(mainWindow, onChange, opts) {
  const prefsFile =
    (opts && opts.prefsFile) || path.join(app.getPath('userData'), 'updater.json');
  let prefs = readUpdaterPrefs(prefsFile);
  let checkPromise = null;
  let startTimer = null;
  let intervalTimer = null;

  // A status only exists when this build can self-update; main.cjs publishes
  // `available: false` for the download before this controller is created.
  const publish = (status) => {
    lastStatus = { ...status, available: true };
    try {
      onChange?.(lastStatus);
    } catch (error) {
      console.error('[updater] status failed:', error);
    }
  };

  const runCheck = () => {
    if (checkPromise) return checkPromise;
    checkPromise = (async () => {
      publish({ state: 'checking' });
      try {
        const result = await autoUpdater.checkForUpdates();
        // The feed event normally settles the state; this covers a renderer
        // waiting on the returned status when no event fired first.
        if (lastStatus.state === 'checking') {
          if (result?.updateInfo?.version) {
            publish({ state: 'available', version: result.updateInfo.version });
          } else {
            publish({ state: 'idle' });
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[updater] check failed:', message);
        publish({ state: 'error', message });
      } finally {
        checkPromise = null;
      }
      return lastStatus;
    })();
    return checkPromise;
  };

  const tick = () => {
    if (!prefs.autoCheck) return;
    void runCheck();
  };

  autoUpdater.autoDownload = true;
  // Keep this true at init: electron-updater registers its quit handler after
  // the download only while the flag is true, so starting with `false` would
  // disable install-on-quit for the whole process. The before-quit hook applies
  // the real preference once the handler is already in place.
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('error', (error) => {
    console.error('[updater]', error instanceof Error ? error.message : error);
    publish({
      state: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  });

  autoUpdater.on('update-available', (info) => {
    availableVersion = info.version;
    publish({ state: 'available', version: info.version });
  });

  autoUpdater.on('update-not-available', () => {
    publish({ state: 'idle' });
  });

  autoUpdater.on('download-progress', (progress) => {
    publish({
      state: 'downloading',
      version: availableVersion ?? undefined,
      percent: Math.round(progress.percent),
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    availableVersion = info.version;
    publish({ state: 'downloaded', version: info.version });
  });

  // The feed is present and the updater is initialized; enable the Settings
  // rows before the first scheduled check (10 s later).
  publish({ state: 'idle' });

  const syncInstallOnQuit = () => {
    autoUpdater.autoInstallOnAppQuit = prefs.installOnQuit;
  };
  app.on('before-quit', syncInstallOnQuit);

  startTimer = setTimeout(tick, START_DELAY);
  intervalTimer = setInterval(tick, CHECK_INTERVAL);

  return {
    available: true,
    getPrefs: () => ({ ...prefs }),
    setPrefs: (patch) => {
      const merged =
        patch && typeof patch === 'object' ? { ...prefs, ...patch } : { ...prefs };
      prefs = writeUpdaterPrefs(prefsFile, merged);
      return { ...prefs };
    },
    checkNow: runCheck,
    install: (win) => installUpdate(win || mainWindow, prefs.installOnQuit),
    dispose: () => {
      if (startTimer) clearTimeout(startTimer);
      if (intervalTimer) clearInterval(intervalTimer);
      startTimer = null;
      intervalTimer = null;
    },
  };
}

module.exports = {
  initUpdater,
  installUpdate,
  readUpdaterPrefs,
  writeUpdaterPrefs,
};
