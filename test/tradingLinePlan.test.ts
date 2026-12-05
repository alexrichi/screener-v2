import { describe, expect, it } from 'vitest';
import type { AlertRule, PriceAlertRule } from '../src/types';
import {
  planAlertLines,
  stripAlertTradingLinesInState,
  type TradingLineView,
} from '../src/lib/tradingLinePlan';
import {
  TRADING_LINE_TYPE,
  type TradingLineProps,
} from '../src/lib/tradingLine';

function priceRule(overrides: Partial<PriceAlertRule> = {}): PriceAlertRule {
  return {
    version: 1,
    kind: 'price',
    id: 'rule-1',
    name: 'BTC level',
    target: {
      kind: 'instrument',
      venue: 'binance',
      velaSymbol: 'BINANCE:BTCUSDT.P',
      symbol: 'BTCUSDT.P',
    },
    timeframe: '15',
    notify: { toast: true, sound: false, system: false, telegram: false },
    enabled: true,
    createdAt: 1,
    updatedAt: 1,
    lastFiredAt: null,
    fireCount: 0,
    price: 100,
    priceText: '100',
    condition: 'crossing',
    frequency: 'once',
    ...overrides,
  };
}

function line(
  id: string,
  refId: string,
  overrides: Partial<TradingLineView> = {},
  props: Partial<TradingLineProps> = {},
): TradingLineView {
  return {
    id,
    props: {
      version: 1,
      kind: 'alert',
      refId,
      name: 'BTC level',
      condition: 'crossing',
      color: '#38c0fd',
      ...props,
    },
    price: 100,
    visible: true,
    text: 'BTC level',
    ...overrides,
  };
}

describe('planAlertLines', () => {
  it('creates a line for an enabled price rule', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [priceRule()],
      drawings: [],
      mode: 'sync',
    });
    expect(plan.create).toEqual([
      {
        ruleId: 'rule-1',
        price: 100,
        props: {
          version: 1,
          kind: 'alert',
          refId: 'rule-1',
          name: 'BTC level',
          condition: 'crossing',
          color: '#38c0fd',
        },
        text: 'BTC level',
      },
    ]);
    expect(plan.update).toEqual([]);
    expect(plan.remove).toEqual([]);
    expect(plan.follow).toEqual([]);
  });

  it('moves an existing line when the rule price changed', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [priceRule({ price: 110 })],
      drawings: [line('dw-1', 'rule-1')],
      mode: 'sync',
    });
    expect(plan.update).toEqual([{ drawingId: 'dw-1', price: 110 }]);
    expect(plan.create).toEqual([]);
    expect(plan.remove).toEqual([]);
  });

  it('returns an empty plan when the line already matches', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [priceRule()],
      drawings: [line('dw-1', 'rule-1')],
      mode: 'sync',
    });
    expect(plan).toEqual({ create: [], update: [], remove: [], follow: [] });
  });

  it('hides the line of a paused rule', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [priceRule({ enabled: false })],
      drawings: [line('dw-1', 'rule-1')],
      mode: 'sync',
    });
    expect(plan.update).toEqual([{ drawingId: 'dw-1', visible: false }]);
    expect(plan.create).toEqual([]);
  });

  it('does not create a line for a paused rule', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [priceRule({ enabled: false })],
      drawings: [],
      mode: 'sync',
    });
    expect(plan.create).toEqual([]);
  });

  it('keeps but hides a line whose rule belongs to another symbol', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [
        priceRule({
          price: 200,
          target: {
            kind: 'instrument',
            venue: 'binance',
            velaSymbol: 'BINANCE:ETHUSDT.P',
            symbol: 'ETHUSDT.P',
          },
        }),
      ],
      drawings: [line('dw-1', 'rule-1')],
      mode: 'sync',
    });
    expect(plan.update).toEqual([{ drawingId: 'dw-1', visible: false }]);
    expect(plan.remove).toEqual([]);
  });

  it('removes a line whose rule is gone', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [],
      drawings: [line('dw-1', 'rule-x')],
      mode: 'sync',
    });
    expect(plan.remove).toEqual(['dw-1']);
    expect(plan.update).toEqual([]);
  });

  it('removes duplicate lines for one rule, keeping the first', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [priceRule()],
      drawings: [line('dw-1', 'rule-1'), line('dw-2', 'rule-1')],
      mode: 'sync',
    });
    expect(plan.remove).toEqual(['dw-2']);
    expect(plan.update).toEqual([]);
  });

  it('leaves trading lines of another kind untouched', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [priceRule()],
      drawings: [
        line('dw-order', 'order-1', {}, { kind: 'order', refId: 'order-1' }),
        line('dw-1', 'rule-1'),
      ],
      mode: 'sync',
    });
    expect(plan.remove).toEqual([]);
  });

  it('ignores chart rules', () => {
    const chartRule: AlertRule = {
      ...priceRule(),
      kind: 'chart',
      script: '',
      inputs: {},
      sites: [],
      includeAlert: false,
      frequency: 'once',
      indicatorTitle: 'Test',
    } as AlertRule;
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [chartRule],
      drawings: [],
      mode: 'sync',
    });
    expect(plan.create).toEqual([]);
  });

  it('follows a dragged line in history mode without writing', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [priceRule({ price: 100 })],
      drawings: [line('dw-1', 'rule-1', { price: 95 })],
      mode: 'history',
    });
    expect(plan.follow).toEqual([{ ruleId: 'rule-1', price: 95 }]);
    expect(plan.create).toEqual([]);
    expect(plan.update).toEqual([]);
    expect(plan.remove).toEqual([]);
  });

  it('never creates in history mode', () => {
    const plan = planAlertLines({
      symbol: 'BINANCE:BTCUSDT.P',
      rules: [priceRule()],
      drawings: [],
      mode: 'history',
    });
    expect(plan.create).toEqual([]);
    expect(plan.follow).toEqual([]);
  });
});

describe('stripAlertTradingLinesInState', () => {
  function stateWith(drawings: unknown[], groups: unknown[] = []): unknown {
    return {
      charts: [{ id: 'cell-1', drawings: { drawings, groups } }],
    };
  }

  it('removes alert trading lines but keeps user drawings and other kinds', () => {
    const state = stateWith(
      [
        { id: 'dw-1', type: TRADING_LINE_TYPE, props: { kind: 'alert' } },
        { id: 'dw-2', type: 'hline', props: {} },
        { id: 'dw-3', type: TRADING_LINE_TYPE, props: { kind: 'order' } },
      ],
      [
        { id: 'g1', ids: ['dw-1', 'dw-2'] },
        { id: 'g2', ids: ['dw-1'] },
        { id: 'g3', ids: ['dw-2'] },
      ],
    );
    const next = stripAlertTradingLinesInState(state) as {
      charts: Array<{
        drawings: { drawings: Array<{ id: string }>; groups: Array<{ id: string; ids: string[] }> };
      }>;
    };
    expect(next.charts[0]!.drawings.drawings.map((drawing) => drawing.id)).toEqual([
      'dw-2',
      'dw-3',
    ]);
    expect(next.charts[0]!.drawings.groups).toEqual([
      { id: 'g1', ids: ['dw-2'] },
      { id: 'g3', ids: ['dw-2'] },
    ]);
  });

  it('returns the original reference when nothing matches', () => {
    const state = stateWith(
      [
        { id: 'dw-1', type: 'hline', props: {} },
        { id: 'dw-2', type: TRADING_LINE_TYPE, props: { kind: 'position' } },
      ],
      [{ id: 'g1', ids: ['dw-1'] }],
    );
    expect(stripAlertTradingLinesInState(state)).toBe(state);
  });

  it('does not mutate the input state', () => {
    const drawings = [
      { id: 'dw-1', type: TRADING_LINE_TYPE, props: { kind: 'alert' } },
      { id: 'dw-2', type: 'hline', props: {} },
    ];
    const groups = [{ id: 'g1', ids: ['dw-1', 'dw-2'] }];
    const state = stateWith(drawings, groups);
    stripAlertTradingLinesInState(state);
    expect(drawings).toHaveLength(2);
    expect(groups).toEqual([{ id: 'g1', ids: ['dw-1', 'dw-2'] }]);
  });
});
