import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The store renders toasts through sonner; keep the module importable in Node.
vi.mock('sonner', () => ({
  toast: Object.assign(() => {}, { info: () => {}, warning: () => {} }),
}));

import {
  addAlertRule,
  alertEvents,
  alertRules,
  alertUnreadCount,
  markAlertsRead,
  pushRuleEvents,
  removeAlertRule,
  setAlertRuleEnabled,
  subscribeAlerts,
  subscribeAlertRules,
  updateAlertRule,
} from '../src/lib/alerts';
import { MAX_ALERT_RULES } from '../src/lib/alertRules';

const BASE = 1_700_000_000_000;

function rulePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    id: 'r1',
    kind: 'chart',
    name: 'Probe',
    target: {
      kind: 'instrument',
      venue: 'binance',
      velaSymbol: 'BINANCE:BTCUSDT.P',
      symbol: 'BTCUSDT.P',
    },
    timeframe: '15',
    script: 'indicator("a")\nalert("hi")\n',
    inputs: {},
    sites: ['Bullish'],
    includeAlert: false,
    frequency: 'once-per-bar-close',
    notify: { toast: false, sound: false, system: false },
    indicatorTitle: 'Probe',
    enabled: true,
    createdAt: 1,
    updatedAt: 1,
    lastFiredAt: null,
    fireCount: 0,
    ...overrides,
  };
}

function event(n: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: `ev-${n}`,
    kind: 'rule',
    ruleId: 'r1',
    venue: 'binance',
    velaSymbol: 'BINANCE:BTCUSDT.P',
    symbol: 'BTCUSDT.P',
    timeframe: '15',
    source: 'Probe',
    site: 'fired',
    message: `message ${n}`,
    price: 100,
    time: BASE + n,
    receivedAt: BASE + n,
    ...overrides,
  };
}

function priceRulePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    id: 'price-1',
    kind: 'price',
    name: 'BTCUSDT.P Crossing 100.0',
    target: {
      kind: 'instrument',
      venue: 'binance',
      velaSymbol: 'BINANCE:BTCUSDT.P',
      symbol: 'BTCUSDT.P',
    },
    timeframe: '15',
    price: 100,
    priceText: '100.0',
    condition: 'crossing',
    frequency: 'once',
    notify: { toast: true, sound: true, system: true, telegram: true },
    enabled: true,
    createdAt: 1,
    updatedAt: 1,
    lastFiredAt: null,
    fireCount: 0,
    ...overrides,
  };
}

describe('alert store rules', () => {
  it('caps rules at MAX_ALERT_RULES and rejects duplicate ids', () => {
    for (let index = 0; index < MAX_ALERT_RULES; index += 1) {
      expect(addAlertRule(rulePayload({ id: `cap-${index}` }))).not.toBeNull();
    }
    expect(alertRules()).toHaveLength(MAX_ALERT_RULES);
    expect(addAlertRule(rulePayload({ id: 'one-more' }))).toBeNull();
    expect(addAlertRule(rulePayload({ id: 'cap-0' }))).toBeNull();
    for (let index = 0; index < MAX_ALERT_RULES; index += 1) {
      removeAlertRule(`cap-${index}`);
    }
    expect(alertRules()).toHaveLength(0);
  });

  it('emits rules-only changes for add, enable and remove, but not for repeats', () => {
    let emits = 0;
    const off = subscribeAlertRules(() => {
      emits += 1;
    });
    expect(addAlertRule(rulePayload({ id: 'emit-1' }))).not.toBeNull();
    expect(emits).toBe(1);
    setAlertRuleEnabled('emit-1', false);
    expect(emits).toBe(2);
    setAlertRuleEnabled('emit-1', false);
    expect(emits).toBe(2);
    removeAlertRule('emit-1');
    expect(emits).toBe(3);
    expect(alertRules().some((rule) => rule.id === 'emit-1')).toBe(false);
    off();
  });
});

describe('alert store events', () => {
  beforeEach(() => {
    addAlertRule(rulePayload({ id: 'r1' }));
  });

  afterEach(() => {
    removeAlertRule('r1');
  });

  it('keeps the newest 500 events, newest first', () => {
    for (let batch = 0; batch < 6; batch += 1) {
      pushRuleEvents(Array.from({ length: 100 }, (_, index) => event(batch * 100 + index)));
    }
    const stored = alertEvents();
    expect(stored).toHaveLength(500);
    expect(stored[0]!.id).toBe('ev-599');
  });

  it('counts unread events, notifies subscribers, and marks them read', () => {
    let calls = 0;
    const off = subscribeAlerts(() => {
      calls += 1;
    });
    pushRuleEvents([event(700), event(701)]);
    const notified = calls;
    expect(notified).toBeGreaterThan(0);
    expect(alertUnreadCount()).toBeGreaterThanOrEqual(2);
    off();
    markAlertsRead();
    expect(alertUnreadCount()).toBe(0);
    pushRuleEvents([event(702)]);
    expect(calls).toBe(notified);
  });

  it('drops live events for rules that are not in the store', () => {
    pushRuleEvents([event(900, { ruleId: 'missing' }), event(901, { ruleId: 'r1' })]);
    expect(alertEvents().some((item) => item.id === 'ev-900')).toBe(false);
    expect(alertEvents().some((item) => item.id === 'ev-901')).toBe(true);
  });

  it('disables a once rule on its first fire and dedupes a replayed event', () => {
    expect(addAlertRule(rulePayload({ id: 'once-1', frequency: 'once' }))).not.toBeNull();
    pushRuleEvents([event(800, { ruleId: 'once-1' })]);
    let rule = alertRules().find((item) => item.id === 'once-1');
    expect(rule?.enabled).toBe(false);
    expect(rule?.fireCount).toBe(1);

    pushRuleEvents([event(800, { ruleId: 'once-1' })]);
    rule = alertRules().find((item) => item.id === 'once-1');
    expect(rule?.fireCount).toBe(1);
    expect(alertEvents().filter((item) => item.id === 'ev-800')).toHaveLength(1);
    removeAlertRule('once-1');
  });
});

describe('updateAlertRule', () => {
  it('updates a price rule in place, preserving runtime fields and order', () => {
    addAlertRule(
      priceRulePayload({ id: 'u1', fireCount: 4, lastFiredAt: BASE }),
    );
    addAlertRule(priceRulePayload({ id: 'u2' }));
    let ruleEmits = 0;
    let eventEmits = 0;
    const offRules = subscribeAlertRules(() => {
      ruleEmits += 1;
    });
    const offEvents = subscribeAlerts(() => {
      eventEmits += 1;
    });

    const updated = updateAlertRule('u1', { price: 101, priceText: '101.0' });
    expect(updated).not.toBeNull();
    if (updated?.kind !== 'price') throw new Error('expected a price rule');
    expect(updated.price).toBe(101);
    expect(updated.priceText).toBe('101.0');
    expect(updated.fireCount).toBe(4);
    expect(updated.lastFiredAt).toBe(BASE);
    expect(updated.enabled).toBe(true);
    expect(updated.createdAt).toBe(1);
    expect(updated.notify).toEqual({
      toast: true,
      sound: true,
      system: true,
      telegram: true,
    });
    expect(alertRules().map((rule) => rule.id)).toEqual(['u2', 'u1']);
    expect(ruleEmits).toBe(1);
    expect(eventEmits).toBe(1);

    offRules();
    offEvents();
    removeAlertRule('u1');
    removeAlertRule('u2');
  });

  it('returns the current object and emits nothing for a no-op', () => {
    addAlertRule(priceRulePayload({ id: 'noop' }));
    const current = alertRules().find((rule) => rule.id === 'noop')!;
    let ruleEmits = 0;
    let eventEmits = 0;
    const offRules = subscribeAlertRules(() => {
      ruleEmits += 1;
    });
    const offEvents = subscribeAlerts(() => {
      eventEmits += 1;
    });

    expect(updateAlertRule('noop', {})).toBe(current);
    expect(updateAlertRule('noop', { price: 100, priceText: '100.0' })).toBe(current);
    expect(alertRules().find((rule) => rule.id === 'noop')).toBe(current);
    expect(ruleEmits).toBe(0);
    expect(eventEmits).toBe(0);

    offRules();
    offEvents();
    removeAlertRule('noop');
  });

  it('rejects an invalid level and leaves the store unchanged', () => {
    addAlertRule(priceRulePayload({ id: 'bad' }));
    const current = alertRules().find((rule) => rule.id === 'bad')!;
    expect(updateAlertRule('bad', { price: 0 })).toBeNull();
    expect(alertRules().find((rule) => rule.id === 'bad')).toBe(current);
    expect(updateAlertRule('missing', { price: 101 })).toBeNull();
    removeAlertRule('bad');
  });
});
