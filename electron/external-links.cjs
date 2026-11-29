const REPO_PATH = '/alexrichi/screener-v2';

/**
 * Links the renderer may hand to the system browser. Keep this an allow-list:
 * the IPC message is a renderer-to-main trust boundary.
 */
function isAllowedExternalUrl(raw) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.hostname === 'hashhedge.com' || url.hostname === 'www.hashhedge.com') {
    return true;
  }
  return (
    url.hostname === 'github.com' &&
    (url.pathname === REPO_PATH || url.pathname.startsWith(`${REPO_PATH}/`))
  );
}

module.exports = { isAllowedExternalUrl };
