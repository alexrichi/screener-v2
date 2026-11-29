/** Public GitHub pages the Help menu opens. */
export const REPORT_BUG_URL = 'https://github.com/alexrichi/screener-v2/issues/new';
export const CHANGELOG_URL =
  'https://github.com/alexrichi/screener-v2/blob/main/CHANGELOG.md';

/**
 * Opens a link outside the app. Electron denies `window.open` and external
 * navigation, so the packaged shell routes it through the preload bridge and
 * its allow-list.
 */
export function openExternal(url: string): void {
  const bridge = typeof window === 'undefined' ? undefined : window.screenerWindow;
  if (bridge?.openExternal) {
    bridge.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
