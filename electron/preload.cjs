const { contextBridge, ipcRenderer } = require('electron');

const buildBuilt = (() => {
  try {
    return ipcRenderer.sendSync('screener:build-built') ?? null;
  } catch {
    return null;
  }
})();

const windowId = (() => {
  try {
    return ipcRenderer.sendSync('screener:window-id') ?? null;
  } catch {
    return null;
  }
})();

contextBridge.exposeInMainWorld('screenerWindow', {
  windowId,
  reserveWindow: () => ipcRenderer.invoke('screener:reserve-window'),
  openWindow: (id) => ipcRenderer.send('screener:open-window', id),
  closeWindow: () => ipcRenderer.send('screener:close-window'),
  listWindows: () => ipcRenderer.invoke('screener:list-windows'),
  focusWindow: (id) => ipcRenderer.send('screener:focus-window', id),
  windowReady: () => ipcRenderer.send('screener:window-ready'),
  onWindowReady: (callback) => {
    const listener = (_event, id) => callback(id);
    ipcRenderer.on('screener:window-ready', listener);
    return () => ipcRenderer.removeListener('screener:window-ready', listener);
  },
  onWindowsChanged: (callback) => {
    ipcRenderer.removeAllListeners('screener:windows-changed');
    ipcRenderer.on('screener:windows-changed', (_event, payload) => callback(payload));
  },
  setTitleBarTheme: (theme) =>
    ipcRenderer.send('screener:titlebar-theme', theme === 'light' ? 'light' : 'dark'),
  minimize: () => ipcRenderer.send('screener:window', 'minimize'),
  toggleMaximize: () => ipcRenderer.send('screener:window', 'toggle-maximize'),
  close: () => ipcRenderer.send('screener:window', 'close'),
  quit: () => ipcRenderer.send('screener:window', 'quit'),
  pickScript: () => ipcRenderer.invoke('screener:pick-script'),
  openExternal: (url) => ipcRenderer.send('screener:open-external', url),
  getUpdateStatus: () => ipcRenderer.invoke('screener:get-update-status'),
  getUpdatePrefs: () => ipcRenderer.invoke('screener:get-update-prefs'),
  setUpdatePrefs: (patch) => ipcRenderer.invoke('screener:set-update-prefs', patch),
  checkForUpdates: () => ipcRenderer.invoke('screener:check-updates'),
  onUpdateStatus: (callback) => {
    ipcRenderer.removeAllListeners('screener:update-status');
    ipcRenderer.on('screener:update-status', (_event, status) => callback(status));
  },
  installUpdate: () => ipcRenderer.send('screener:install-update'),
  buildBuilt,
});
