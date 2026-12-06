import { describe, expect, it } from 'vitest';
import { alertDraftFromRule, scanAlertSites, scriptTitle } from '../src/lib/alertSites';
import type { ChartAlertRule } from '../src/types';

describe('scanAlertSites', () => {
  it('reads positional and named titles in source order', () => {
    const scan = scanAlertSites(`//@version=6
indicator("Demo")
alertcondition(close > open, "Bullish")
alertcondition(close < open, title = "Bearish")
`);
    expect(scan.conditions).toEqual(['Bullish', 'Bearish']);
    expect(scan.untitled).toBe(0);
  });

  it('ignores calls inside comments and string literals', () => {
    const scan = scanAlertSites(`indicator("Demo")
// alertcondition(close > open, "Nope line")
/* alertcondition(close > open, "Nope block") */
s = "alertcondition(close > open, 'Nope')"
s2 = 'alert("Nope")'
`);
    expect(scan.conditions).toEqual([]);
    expect(scan.untitled).toBe(0);
    expect(scan.hasAlert).toBe(false);
  });

  it('counts alertcondition calls without a static title', () => {
    const scan = scanAlertSites(`indicator("Demo")
alertcondition(ta.crossover(fast, slow))
alertcondition(ta.crossunder(fast, slow), title = cond ? "A" : "B")
`);
    expect(scan.conditions).toEqual([]);
    expect(scan.untitled).toBe(2);
  });

  it('detects plain alert() calls but not alertcondition', () => {
    expect(scanAlertSites('indicator("a")\nalert("hi")\n').hasAlert).toBe(true);
    expect(
      scanAlertSites('indicator("a")\nalertcondition(close > open, "X")\n').hasAlert,
    ).toBe(false);
  });

  it('lists a repeated title once', () => {
    const scan = scanAlertSites(
      'indicator("a")\nalertcondition(close > open, "Dup")\nalertcondition(close < open, "Dup")\n',
    );
    expect(scan.conditions).toEqual(['Dup']);
  });
});

describe('alertDraftFromRule', () => {
  it('rebuilds the dialog draft from the stored script snapshot', () => {
    const script = 'indicator("Demo")\nalertcondition(close > open, "Bull")\nalert("x")\n';
    const rule: ChartAlertRule = {
      version: 1,
      id: 'alert-1',
      kind: 'chart',
      name: 'BTC Bull',
      target: {
        kind: 'instrument',
        venue: 'binance',
        velaSymbol: 'BINANCE:BTCUSDT.P',
        symbol: 'BTCUSDT.P',
      },
      timeframe: '15',
      notify: { toast: true, sound: true, system: true, telegram: false },
      enabled: true,
      createdAt: 1,
      updatedAt: 2,
      lastFiredAt: null,
      fireCount: 0,
      script,
      inputs: { length: 14 },
      sites: ['Bull'],
      includeAlert: false,
      frequency: 'once-per-bar-close',
      indicatorTitle: 'Demo',
    };
    expect(alertDraftFromRule(rule)).toEqual({
      source: script,
      indicatorTitle: 'Demo',
      symbol: 'BTCUSDT.P',
      timeframe: '15',
      venue: 'binance',
      velaSymbol: 'BINANCE:BTCUSDT.P',
      sites: ['Bull'],
      hasAlert: true,
      untitled: 0,
      inputs: { length: 14 },
    });
  });
});

describe('scriptTitle', () => {
  it('reads positional and named titles of indicators and strategies', () => {
    expect(scriptTitle('indicator("RSI probe")')).toBe('RSI probe');
    expect(scriptTitle('strategy(title = "Bot")')).toBe('Bot');
  });

  it('returns null without a static title', () => {
    expect(scriptTitle('indicator(name)')).toBeNull();
    expect(scriptTitle('plot(close)')).toBeNull();
  });
});
