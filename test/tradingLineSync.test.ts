import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { SerializedDrawing } from '@luxalgo/vela';
import type { ChartCell, VelaWorkspace } from '@luxalgo/vela/workspace';
import type { AlertRule, PriceAlertRule } from '../src/types';

const alerts = vi.hoisted(() => ({
  alertRules: vi.fn<() => readonly AlertRule[]>(),
  updateAlertRule: vi.fn<(id: string, patch: Partial<AlertRule>) => AlertRule | null>(),
  removeAlertRule: vi.fn<(id: string) => void>(),
  subscribeAlertRules: vi.fn<(listener: () => void) => () => void>(),
}));

vi.mock('../src/lib/alerts', () => alerts);

import { TRADING_LINE_TYPE, tradingLinePropsOf } from '../src/lib/tradingLine';
import {
  attachAlertLines,
  setTradingLineActionHandler,
  withTradingLineSync,
  type TradingLineActionEvent,
} from '../src/lib/velaAlertLines';

const SYMBOL = 'BINANCE:BTCUSDT.P';
const LABEL = 'BTCUSDT.P Crossing 100.0';

function priceRule(overrides: Partial<PriceAlertRule> = {}): PriceAlertRule {
  return {
    version: 1,
    id: 'price-1',
    kind: 'price',
    name: LABEL,
    target: {
      kind: 'instrument',
      venue: 'binance',
      velaSymbol: SYMBOL,
      symbol: 'BTCUSDT.P',
    },
    timeframe: '15',
    price: 100,
    priceText: '100.0',
    condition: 'crossing',
    frequency: 'once',
    notify: { toast: false, sound: false, system: false, telegram: false },
    enabled: true,
    createdAt: 1,
    updatedAt: 1,
    lastFiredAt: null,
    fireCount: 0,
    ...overrides,
  };
}

type Handler = (payload: unknown) => void;

interface AddInit {
  anchors: SerializedDrawing['anchors'];
  text?: SerializedDrawing['text'];
  style?: SerializedDrawing['style'];
  props?: Record<string, unknown>;
}

class FakeChart {
  readonly handlers = new Map<string, Set<Handler>>();
  readonly store = new Map<string, SerializedDrawing>();
  private seq = 0;

  readonly drawings = {
    supported: true,
    all: () => [...this.store.values()],
    add: vi.fn((type: string, init: AddInit): SerializedDrawing | null => {
      const drawing: SerializedDrawing = {
        id: `dw-${(this.seq += 1)}`,
        type,
        paneId: 'price',
        anchors: init.anchors,
        style: init.style ?? { lineColor: '#fff', lineWidth: 1, lineStyle: 'solid' },
        text: init.text,
        props: init.props,
        locked: false,
        visible: true,
        zIndex: 1,
        createdAt: 1,
      };
      this.store.set(drawing.id, drawing);
      return drawing;
    }),
    updateMany: vi.fn(
      (patches: ReadonlyArray<{ id: string; patch: Partial<SerializedDrawing> }>) => {
        for (const { id, patch } of patches) {
          const current = this.store.get(id);
          if (!current) continue;
          const props =
            patch.props !== undefined
              ? { ...current.props, ...patch.props }
              : current.props;
          this.store.set(id, { ...current, ...patch, props });
          this.emit('drawing:edited', { id });
        }
      },
    ),
    remove: vi.fn((id: string) => {
      if (!this.store.delete(id)) return;
      this.emit('drawing:removed', { id });
    }),
    removeMany: vi.fn((ids: readonly string[]) => {
      for (const id of ids) {
        if (!this.store.delete(id)) continue;
        this.emit('drawing:removed', { id });
      }
    }),
  };

  readonly replay = { bounds: { last: 1_700_000_000_000 } };

  on(event: string, handler: Handler): () => void {
    const set = this.handlers.get(event) ?? new Set<Handler>();
    set.add(handler);
    this.handlers.set(event, set);
    return () => set.delete(handler);
  }

  emit(event: string, payload: unknown): void {
    for (const handler of [...(this.handlers.get(event) ?? [])]) handler(payload);
  }

  symbolFacts(): { mintick: number } {
    return { mintick: 0.1 };
  }
}

let chart: FakeChart;
let rules: AlertRule[];
let listener: (() => void) | null;
let cleanup: (() => void) | null;
let actionHandler: Mock<(event: TradingLineActionEvent) => void>;

function boot(): void {
  chart = new FakeChart();
  const cell = { id: 'main', symbol: SYMBOL, chart } as unknown as ChartCell;
  const ws = {
    cells: () => [cell],
    on: () => () => {},
    active: cell,
  } as unknown as VelaWorkspace;
  cleanup = attachAlertLines(ws);
}

function line(): SerializedDrawing {
  return [...chart.store.values()][0]!;
}

beforeEach(() => {
  rules = [priceRule()];
  listener = null;
  actionHandler = vi.fn<(event: TradingLineActionEvent) => void>();
  setTradingLineActionHandler(actionHandler);
  alerts.alertRules.mockImplementation(() => rules);
  alerts.updateAlertRule.mockReset();
  alerts.updateAlertRule.mockImplementation((id, patch) => {
    let next: AlertRule | null = null;
    rules = rules.map((rule) => {
      if (rule.id !== id) return rule;
      next = { ...rule, ...patch, updatedAt: Date.now() } as AlertRule;
      return next;
    });
    listener?.();
    return next;
  });
  alerts.removeAlertRule.mockReset();
  alerts.subscribeAlertRules.mockImplementation((callback) => {
    listener = callback;
    return () => {
      if (listener === callback) listener = null;
    };
  });
  boot();
  chart.drawings.add.mockClear();
});

afterEach(() => {
  cleanup?.();
  cleanup = null;
  setTradingLineActionHandler(null);
  vi.restoreAllMocks();
});

describe('attachAlertLines', () => {
  it('creates one trading line with refId props and no native hline', () => {
    expect(chart.store.size).toBe(1);
    const created = line();
    expect(created.type).toBe(TRADING_LINE_TYPE);
    expect(created.anchors[0]?.price).toBe(100);
    expect(created.text?.value).toBe(LABEL);
    expect(tradingLinePropsOf(created)).toEqual({
      version: 1,
      kind: 'alert',
      refId: 'price-1',
      name: LABEL,
      condition: 'crossing',
      color: '#38c0fd',
    });
  });

  it('does not duplicate the line on a no-op reconcile', () => {
    listener?.();
    expect(chart.drawings.add).not.toHaveBeenCalled();
    expect(chart.drawings.updateMany).not.toHaveBeenCalled();
    expect(chart.store.size).toBe(1);
  });

  it('moves the rule when the line is dragged, without a reconcile write', () => {
    const drawing = line();
    chart.store.set(drawing.id, {
      ...drawing,
      anchors: [{ time: drawing.anchors[0]!.time, price: 105.04 }],
    });
    chart.emit('drawing:edited', { id: drawing.id });
    expect(alerts.updateAlertRule).toHaveBeenCalledWith('price-1', {
      price: 105.04,
      priceText: '105.0',
    });
    expect(chart.drawings.updateMany).not.toHaveBeenCalled();
    expect(line().anchors[0]?.price).toBe(105.04);
    expect(line().text?.value).toBe(LABEL);
  });

  it('removes the rule when the line is deleted by the user', () => {
    chart.drawings.remove(line().id);
    expect(alerts.removeAlertRule).toHaveBeenCalledWith('price-1');
  });

  it('does not remove the rule for an app-driven removal', () => {
    withTradingLineSync(() => chart.drawings.remove(line().id));
    expect(alerts.removeAlertRule).not.toHaveBeenCalled();
  });

  it('routes a click on the pill and its X to the app handler', () => {
    const drawing = line();
    chart.emit('drawing:click', { id: drawing.id, part: 'body' });
    expect(actionHandler).toHaveBeenLastCalledWith({
      action: 'edit',
      props: expect.objectContaining({ kind: 'alert', refId: 'price-1' }),
    });
    chart.emit('drawing:click', { id: drawing.id, part: 'remove' });
    expect(actionHandler).toHaveBeenLastCalledWith({
      action: 'remove',
      props: expect.objectContaining({ kind: 'alert', refId: 'price-1' }),
    });
  });

  it('follows the line on undo and writes nothing to the chart', () => {
    const drawing = line();
    chart.store.set(drawing.id, {
      ...drawing,
      anchors: [{ time: drawing.anchors[0]!.time, price: 90 }],
    });
    chart.emit('drawing:history', { action: 'undo' });
    expect(alerts.updateAlertRule).toHaveBeenCalledWith('price-1', {
      price: 90,
      priceText: '90.0',
    });
    expect(chart.drawings.updateMany).not.toHaveBeenCalled();
    expect(chart.drawings.add).not.toHaveBeenCalled();
  });

  it('keeps the rule when undo removes the line', () => {
    chart.store.delete(line().id);
    chart.emit('drawing:history', { action: 'undo' });
    expect(alerts.removeAlertRule).not.toHaveBeenCalled();
    expect(alerts.updateAlertRule).not.toHaveBeenCalled();
    expect(chart.store.size).toBe(0);
  });

  it('removes a legacy native alert hline', () => {
    const old: SerializedDrawing = {
      id: 'legacy-1',
      type: 'hline',
      paneId: 'price',
      anchors: [{ time: 1, price: 100 }],
      style: { lineColor: '#38c0fd', lineWidth: 1, lineStyle: 'dashed' },
      text: { value: LABEL, size: 'normal', hAlign: 'left', vAlign: 'center' },
      locked: false,
      visible: true,
      zIndex: 1,
      createdAt: 1,
    };
    chart.store.set(old.id, old);
    listener?.();
    expect(chart.store.has('legacy-1')).toBe(false);
    expect(chart.store.size).toBe(1);
  });

  it('keeps an undo on the cell that emitted it in a multi-cell grid', () => {
    cleanup?.();
    const chartB = new FakeChart();
    const cellA = { id: 'main', symbol: SYMBOL, chart } as unknown as ChartCell;
    const cellB = { id: 'alt', symbol: SYMBOL, chart: chartB } as unknown as ChartCell;
    cleanup = attachAlertLines({
      cells: () => [cellA, cellB],
      on: () => () => {},
      active: cellA,
    } as unknown as VelaWorkspace);

    const a = line();
    chart.store.set(a.id, {
      ...a,
      anchors: [{ time: a.anchors[0]!.time, price: 110 }],
    });
    chart.emit('drawing:edited', { id: a.id });
    expect(rules[0]!.kind === 'price' && rules[0]!.price).toBe(110);
    expect([...chartB.store.values()][0]!.anchors[0]?.price).toBe(110);

    chart.store.set(a.id, {
      ...chart.store.get(a.id)!,
      anchors: [{ time: a.anchors[0]!.time, price: 100 }],
    });
    chart.emit('drawing:history', { action: 'undo' });
    expect(rules[0]!.kind === 'price' && rules[0]!.price).toBe(100);
    expect([...chartB.store.values()][0]!.anchors[0]?.price).toBe(110);

    listener?.();
    expect([...chartB.store.values()][0]!.anchors[0]?.price).toBe(100);
  });
});
