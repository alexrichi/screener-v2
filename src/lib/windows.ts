/** Window id of the primary window; extra windows carry `w...` ids. */
export const MAIN_WINDOW_ID = 'main';

export function tabOwner(tab: { owner?: string }): string {
  return tab.owner ?? MAIN_WINDOW_ID;
}

/** Bridge id, or main when the bridge is absent (browser) or empty. */
export function windowIdFromBridge(value: string | null | undefined): string {
  return value !== null && value !== undefined && value.trim().length > 0
    ? value
    : MAIN_WINDOW_ID;
}

/** The active tab is per window; main keeps the original key. */
export function activeTabKey(windowId: string): string {
  return windowId === MAIN_WINDOW_ID
    ? 'screener.activeTab'
    : `screener.activeTab.window.${windowId}`;
}

/** localStorage key of a tab's Vela workspace document. */
export function workspaceStorageKey(tabId: string): string {
  return `screener-v2:ws:${tabId}`;
}

/** Stored tab owner; undefined for main so the field stays out of JSON. */
export function ownerFor(windowId: string): string | undefined {
  return windowId === MAIN_WINDOW_ID ? undefined : windowId;
}

export function ownedTabs<T extends { owner?: string }>(
  tabs: readonly T[],
  windowId: string,
): T[] {
  return tabs.filter((tab) => tabOwner(tab) === windowId);
}

/** Move a tab into `windowId`; main stores no owner. */
export function moveTabOwner<T extends { id: string; owner?: string }>(
  tabs: readonly T[],
  tabId: string,
  windowId: string,
): T[] {
  const owner = ownerFor(windowId);
  return tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const next = { ...tab };
    delete next.owner;
    if (owner !== undefined) next.owner = owner;
    return next;
  });
}

export function addOwnedTab<T extends { id: string; owner?: string }>(
  tabs: readonly T[],
  tab: T,
  windowId: string,
): T[] {
  const owner = ownerFor(windowId);
  const next = { ...tab };
  delete next.owner;
  if (owner !== undefined) next.owner = owner;
  return [...tabs, next];
}

/** Tab to activate after `removedId` closes. */
export function nextActiveTabId(
  tabs: readonly { id: string }[],
  removedId: string,
  activeId: string,
): string {
  if (activeId !== removedId) return activeId;
  const index = tabs.findIndex((tab) => tab.id === removedId);
  if (index < 0) return activeId;
  return tabs[index + 1]?.id ?? tabs[index - 1]?.id ?? '';
}

/** Drops tabs owned by a window that no longer exists; main is always kept. */
export function pruneDeadOwners<T extends { id: string; owner?: string }>(
  tabs: readonly T[],
  liveIds: readonly string[],
): { tabs: T[]; removedIds: string[] } {
  const live = new Set(liveIds);
  const kept: T[] = [];
  const removedIds: string[] = [];
  for (const tab of tabs) {
    const owner = tabOwner(tab);
    if (owner === MAIN_WINDOW_ID || live.has(owner)) kept.push(tab);
    else removedIds.push(tab.id);
  }
  return { tabs: kept, removedIds };
}
