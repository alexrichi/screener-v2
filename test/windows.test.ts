import { describe, expect, it } from 'vitest';
import {
  activeTabKey,
  addOwnedTab,
  MAIN_WINDOW_ID,
  moveTabOwner,
  nextActiveTabId,
  ownedTabs,
  ownerFor,
  pruneDeadOwners,
  tabOwner,
  windowIdFromBridge,
} from '../src/lib/windows';

describe('window ownership', () => {
  it('treats a missing owner as the main window', () => {
    expect(tabOwner({})).toBe(MAIN_WINDOW_ID);
    expect(tabOwner({ owner: 'w1' })).toBe('w1');
    expect(tabOwner({ owner: 'main' })).toBe(MAIN_WINDOW_ID);
  });

  it('normalizes the bridge window id', () => {
    expect(windowIdFromBridge('w2')).toBe('w2');
    expect(windowIdFromBridge('main')).toBe('main');
    expect(windowIdFromBridge(null)).toBe(MAIN_WINDOW_ID);
    expect(windowIdFromBridge(undefined)).toBe(MAIN_WINDOW_ID);
    expect(windowIdFromBridge('')).toBe(MAIN_WINDOW_ID);
    expect(windowIdFromBridge('   ')).toBe(MAIN_WINDOW_ID);
  });

  it('keys the active tab per window', () => {
    expect(activeTabKey(MAIN_WINDOW_ID)).toBe('screener.activeTab');
    expect(activeTabKey('w3')).toBe('screener.activeTab.window.w3');
    expect(ownerFor(MAIN_WINDOW_ID)).toBeUndefined();
    expect(ownerFor('w3')).toBe('w3');
  });

  it('filters tabs for one window', () => {
    const tabs = [{ id: 'a' }, { id: 'b', owner: 'w1' }, { id: 'c', owner: 'main' }];
    expect(ownedTabs(tabs, MAIN_WINDOW_ID).map((tab) => tab.id)).toEqual(['a', 'c']);
    expect(ownedTabs(tabs, 'w1').map((tab) => tab.id)).toEqual(['b']);
    expect(ownedTabs(tabs, 'w9')).toEqual([]);
  });

  it('moves one tab to another owner', () => {
    const tabs = [
      { id: 'a', owner: 'w1', symbol: 'BTCUSDT' },
      { id: 'b', owner: 'w1', symbol: 'ETHUSDT' },
    ];
    const moved = moveTabOwner(tabs, 'b', MAIN_WINDOW_ID);
    expect(tabOwner(moved[0])).toBe('w1');
    expect(moved[1]).toEqual({ id: 'b', symbol: 'ETHUSDT' });
    expect(moved[1].owner).toBeUndefined();
    expect(moveTabOwner(tabs, 'a', 'w2')[0].owner).toBe('w2');
    expect(moveTabOwner(tabs, 'missing', 'w2')).toEqual(tabs);
    expect(moveTabOwner([{ id: 'a', owner: 'w1' }], 'a', MAIN_WINDOW_ID)).toEqual([
      { id: 'a' },
    ]);
  });

  it('appends a tab owned by the creating window', () => {
    const tabs = [{ id: 'a' }];
    const fresh = { id: 'b', symbol: 'SOLUSDT' };
    expect(addOwnedTab(tabs, fresh, MAIN_WINDOW_ID)).toEqual([{ id: 'a' }, fresh]);
    expect(addOwnedTab(tabs, fresh, 'w1')).toEqual([{ id: 'a' }, { ...fresh, owner: 'w1' }]);
    expect(tabs).toHaveLength(1);
  });

  it('picks the next tab after the active one closes', () => {
    const tabs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(nextActiveTabId(tabs, 'b', 'a')).toBe('a');
    expect(nextActiveTabId(tabs, 'b', 'b')).toBe('c');
    expect(nextActiveTabId(tabs, 'c', 'c')).toBe('b');
    expect(nextActiveTabId(tabs, 'a', 'a')).toBe('b');
    expect(nextActiveTabId([{ id: 'a' }], 'a', 'a')).toBe('');
    expect(nextActiveTabId(tabs, 'missing', 'missing')).toBe('missing');
  });

  it('prunes tabs of windows that no longer exist', () => {
    const tabs = [
      { id: 'main-1' },
      { id: 'main-2', owner: 'main' },
      { id: 'w1-tab', owner: 'w1' },
      { id: 'w2-tab', owner: 'w2' },
    ];
    const pruned = pruneDeadOwners(tabs, [MAIN_WINDOW_ID, 'w1']);
    expect(pruned.tabs.map((tab) => tab.id)).toEqual(['main-1', 'main-2', 'w1-tab']);
    expect(pruned.removedIds).toEqual(['w2-tab']);
    expect(pruneDeadOwners(tabs, [MAIN_WINDOW_ID])).toEqual({
      tabs: [tabs[0], tabs[1]],
      removedIds: ['w1-tab', 'w2-tab'],
    });
  });
});
