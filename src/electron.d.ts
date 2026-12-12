export {};

declare global {
  /** Latest updater state pushed by electron/updater.src.cjs. */
  interface ScreenerUpdateStatus {
    state: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'error';
    version?: string;
    percent?: number;
    message?: string;
    /** False when this build cannot self-update (dev, browser, missing feed). */
    available: boolean;
  }

  interface ScreenerUpdatePrefs {
    autoCheck: boolean;
    installOnQuit: boolean;
  }

  interface ScreenerWindowInfo {
    id: string;
    title: string;
  }

  interface Window {
    /** Narrow bridge exposed by electron/preload.cjs; absent in the browser. */
    screenerWindow?: {
      /** This window's app id; `main` for the primary window, null in the browser. */
      windowId: string | null;
      /** Allocate an id for a new window; null at the window cap. */
      reserveWindow: () => Promise<string | null>;
      /** Create the reserved window; the renderer writes the tab owner first. */
      openWindow: (id: string) => void;
      closeWindow: () => void;
      listWindows: () => Promise<ScreenerWindowInfo[]>;
      focusWindow: (id: string) => void;
      /** Tell the shell this window's first workspace has painted. */
      windowReady: () => void;
      /** Fires when any window reports its first painted workspace. */
      onWindowReady: (callback: (windowId: string) => void) => () => void;
      onWindowsChanged: (
        callback: (payload: { windows: ScreenerWindowInfo[]; quitting: boolean }) => void,
      ) => void;
      setTitleBarTheme: (theme: 'dark' | 'light') => void;
      minimize: () => void;
      toggleMaximize: () => void;
      close: () => void;
      quit: () => void;
      /** Native open dialog with Pine/TXT/All filters; returns the selected text. */
      pickScript: () => Promise<
        { name: string; text: string } | { error: string } | null
      >;
      /** Opens an allow-listed partner link in the system browser. */
      openExternal: (url: string) => void;
      /** Latest updater state; the title bar shows a button when downloaded. */
      getUpdateStatus: () => Promise<ScreenerUpdateStatus>;
      onUpdateStatus: (callback: (status: ScreenerUpdateStatus) => void) => void;
      installUpdate: () => void;
      /** Updater preferences stored by the main process before any window opens. */
      getUpdatePrefs: () => Promise<ScreenerUpdatePrefs>;
      setUpdatePrefs: (patch: Partial<ScreenerUpdatePrefs>) => Promise<ScreenerUpdatePrefs>;
      /** Runs one check now and returns the settled state. */
      checkForUpdates: () => Promise<ScreenerUpdateStatus>;
      /** Packaged executable mtime as `YYYYMMDDHHMM` UTC; null in dev. */
      buildBuilt: string | null;
    };
  }
}
