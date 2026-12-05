import type { DrawingText, SerializedDrawing, Vela } from '@luxalgo/vela';
import type { ChartCell, VelaWorkspace } from '@luxalgo/vela/workspace';
import type { AlertRule, PriceAlertRule } from '../types';
import {
  planAlertLines,
  type TradingLinePlan,
  type TradingLineView,
} from './tradingLinePlan';
import {
  TRADING_LINE_TYPE,
  tradingLinePropsOf,
  type TradingLineProps,
} from './tradingLine';
import { alertRules, removeAlertRule, subscribeAlertRules, updateAlertRule } from './alerts';
import { formatPrice } from './format';
import { priceDecimals, tickDecimals } from './priceAlert';

const LEGACY_HLINE_COLOR = '#38c0fd';

/** A click on a trading line's pill or its delete marker. */
export interface TradingLineActionEvent {
  action: 'edit' | 'remove';
  props: TradingLineProps;
}

let actionHandler: ((event: TradingLineActionEvent) => void) | null = null;

/** The app owns what a click does (open the alert dialog, delete the rule). */
export function setTradingLineActionHandler(
  handler: ((event: TradingLineActionEvent) => void) | null,
): void {
  actionHandler = handler;
}

/** Depth of app-initiated drawing writes whose events must not feed back. */
let muteDepth = 0;

/**
 * Run app-initiated drawing writes (add, updateMany, remove) with the sync
 * events they emit ignored, so a write never re-enters the reconciler. Vela
 * emits synchronously.
 */
export function withTradingLineSync<T>(fn: () => T): T {
  muteDepth += 1;
  try {
    return fn();
  } finally {
    muteDepth -= 1;
  }
}

function decimalsFor(chart: Vela, rule: PriceAlertRule): number {
  let mintick: number | undefined;
  try {
    mintick = chart.symbolFacts()?.mintick;
  } catch {
    /* the chart can be between teardown and destroy */
  }
  if (mintick && Number.isFinite(mintick) && mintick > 0) return tickDecimals(mintick);
  return priceDecimals(rule.priceText);
}

/** The latest loaded bar time; the line only uses it to pin its drag handle. */
function lineTime(chart: Vela): number {
  try {
    const last = chart.replay.bounds?.last;
    if (typeof last === 'number' && Number.isFinite(last)) return last;
  } catch {
    /* the chart can be between teardown and destroy */
  }
  return Date.now();
}

function defaultText(): DrawingText {
  return { value: '', size: 'normal', hAlign: 'center', vAlign: 'center' };
}

/**
 * Reconcile one price alert with one full-width `screener.tradeline` per chart
 * cell, follow a dragged line back into the rule, and delete a rule when the
 * user deletes its line. The lines are app-owned views of the rules; the host
 * strips them from saved documents so a reload recreates them.
 *
 * The action handler is owned by `App` and is not cleared here.
 */
export function attachAlertLines(ws: VelaWorkspace): () => void {
  const detachers = new Map<string, () => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const busy = new Set<string>();
  const offs: Array<() => void> = [];
  /** Cell id -> drawing id -> props. `drawing:removed` carries only the id. */
  const knownCells = new Map<string, Map<string, TradingLineProps>>();
  /**
   * While an undo/redo pass follows the chart, a rules emit from that follow must
   * not fan out a sibling sync: it would write the sibling's stale line (and add
   * an undo step on that cell) in the middle of the pass.
   */
  let historyDepth = 0;

  const afterZero = (fn: () => void): void => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      fn();
    }, 0);
    timers.add(timer);
  };

  const knownOf = (cellId: string): Map<string, TradingLineProps> => {
    let map = knownCells.get(cellId);
    if (!map) {
      map = new Map();
      knownCells.set(cellId, map);
    }
    return map;
  };

  const findDrawing = (chart: Vela, id: string): SerializedDrawing | undefined =>
    chart.drawings.all().find((entry) => entry.id === id);

  const remember = (cellId: string, drawing: SerializedDrawing): void => {
    const props = tradingLinePropsOf(drawing);
    if (props) knownOf(cellId).set(drawing.id, props);
    else knownOf(cellId).delete(drawing.id);
  };

  /** Rebuild one cell's props cache from the live drawings. */
  const rebuildKnown = (cell: ChartCell): void => {
    const map = knownOf(cell.id);
    map.clear();
    for (const drawing of cell.chart.drawings.all()) {
      const props = tradingLinePropsOf(drawing);
      if (props) map.set(drawing.id, props);
    }
  };

  /**
   * Drop the native alert `hline`s the previous build drew. They are a migration
   * from the former feature, not user drawings: match the app color and an
   * alert name, then remove them muted.
   */
  const removeLegacyHlines = (cell: ChartCell, rules: readonly AlertRule[]): void => {
    const names = new Set<string>();
    for (const rule of rules) {
      if (rule.kind === 'price') names.add(rule.name);
    }
    if (names.size === 0) return;
    const ids = cell.chart.drawings
      .all()
      .filter(
        (drawing) =>
          drawing.type === 'hline' &&
          drawing.style?.lineColor?.toLowerCase() === LEGACY_HLINE_COLOR &&
          names.has((drawing.text?.value ?? '').trim()),
      )
      .map((drawing) => drawing.id);
    if (ids.length === 0) return;
    withTradingLineSync(() => {
      cell.chart.drawings.removeMany(ids);
    });
  };

  const applyPlan = (cell: ChartCell, plan: TradingLinePlan): void => {
    const chart = cell.chart;

    for (const id of plan.remove) {
      withTradingLineSync(() => {
        chart.drawings.remove(id);
      });
    }

    for (const item of plan.create) {
      const time = lineTime(chart);
      withTradingLineSync(() => {
        chart.drawings.add(TRADING_LINE_TYPE, {
          anchors: [{ time, price: item.price }],
          text: {
            value: item.text,
            size: 'normal',
            hAlign: 'left',
            vAlign: 'center',
          },
          style: { lineColor: item.props.color, lineWidth: 1, lineStyle: 'dashed' },
          props: { ...item.props },
        });
      });
    }

    if (plan.update.length > 0) {
      const current = new Map(chart.drawings.all().map((drawing) => [drawing.id, drawing]));
      const patches: Array<{ id: string; patch: Partial<SerializedDrawing> }> = [];
      for (const item of plan.update) {
        const drawing = current.get(item.drawingId);
        if (!drawing) continue;
        const patch: Partial<SerializedDrawing> = {};
        if (item.price !== undefined) {
          const first = drawing.anchors[0];
          patch.anchors = [
            { time: first?.time ?? lineTime(chart), price: item.price },
            ...drawing.anchors.slice(1),
          ];
        }
        if (item.visible !== undefined) patch.visible = item.visible;
        if (item.props !== undefined) patch.props = { ...item.props };
        if (item.text !== undefined) {
          patch.text = { ...(drawing.text ?? defaultText()), value: item.text };
        }
        patches.push({ id: item.drawingId, patch });
      }
      if (patches.length > 0) {
        // ponytail: Vela has no no-history write seam, so a rules-driven move of a
        // line is an undo step in that cell. The dragged cell itself diffs to
        // nothing (raw price), so its drag stays a single user undo step.
        withTradingLineSync(() => {
          chart.drawings.updateMany(patches);
        });
      }
    }

    // History mode: the chart wins, so the rule takes the line's price and the
    // line is never written here. Keep the raw level so the next sync is a no-op.
    for (const item of plan.follow) {
      if (!(item.price > 0) || !Number.isFinite(item.price)) continue;
      const rule = alertRules().find((entry) => entry.id === item.ruleId);
      if (!rule || rule.kind !== 'price') continue;
      updateAlertRule(item.ruleId, {
        price: item.price,
        priceText: formatPrice(item.price, decimalsFor(chart, rule)),
      });
    }
  };

  const syncCell = (cell: ChartCell, mode: 'sync' | 'history'): void => {
    if (busy.has(cell.id)) return;
    busy.add(cell.id);
    try {
      const rules = alertRules();
      if (mode === 'sync') removeLegacyHlines(cell, rules);
      const drawings: TradingLineView[] = [];
      for (const drawing of cell.chart.drawings.all()) {
        const props = tradingLinePropsOf(drawing);
        if (!props) continue;
        drawings.push({
          id: drawing.id,
          props,
          price: drawing.anchors[0]?.price ?? null,
          visible: drawing.visible,
          text: drawing.text?.value ?? null,
        });
      }
      const plan = planAlertLines({ symbol: cell.symbol, rules, drawings, mode });
      applyPlan(cell, plan);
      rebuildKnown(cell);
    } finally {
      busy.delete(cell.id);
    }
  };

  const syncAll = (mode: 'sync' | 'history'): void => {
    for (const cell of ws.cells()) syncCell(cell, mode);
  };

  const onEdited = (cell: ChartCell, id: string): void => {
    if (muteDepth > 0) return;
    const drawing = findDrawing(cell.chart, id);
    if (!drawing) {
      knownOf(cell.id).delete(id);
      return;
    }
    const props = tradingLinePropsOf(drawing);
    if (!props) {
      knownOf(cell.id).delete(id);
      return;
    }
    knownOf(cell.id).set(id, props);
    if (props.kind !== 'alert' || !props.refId) return;
    const price = drawing.anchors[0]?.price;
    if (price === undefined || !Number.isFinite(price) || price <= 0) return;
    const rule = alertRules().find((entry) => entry.id === props.refId);
    if (!rule || rule.kind !== 'price') return;
    const priceText = formatPrice(price, decimalsFor(cell.chart, rule));
    // The raw level matches the drawing, so the reconcile that follows the
    // rule update has nothing to write and the drag stays one undo step.
    if (price === rule.price && priceText === rule.priceText) return;
    updateAlertRule(props.refId, { price, priceText });
  };

  const onRemoved = (cell: ChartCell, id: string): void => {
    if (muteDepth > 0) return;
    const known = knownCells.get(cell.id);
    const props = known?.get(id);
    known?.delete(id);
    if (props && props.kind === 'alert' && props.refId) removeAlertRule(props.refId);
  };

  const onClick = (cell: ChartCell, id: string, part: string | null): void => {
    if (muteDepth > 0) return;
    const drawing = findDrawing(cell.chart, id);
    if (!drawing) return;
    const props = tradingLinePropsOf(drawing);
    if (!props || props.kind !== 'alert') return;
    actionHandler?.({ action: part === 'remove' ? 'remove' : 'edit', props });
  };

  const onHistory = (cell: ChartCell): void => {
    if (muteDepth > 0) return;
    historyDepth += 1;
    try {
      syncCell(cell, 'history');
    } finally {
      historyDepth -= 1;
    }
  };

  const onCreated = (cell: ChartCell, id: string): void => {
    if (muteDepth > 0) return;
    const drawing = findDrawing(cell.chart, id);
    if (drawing) remember(cell.id, drawing);
    // A user copy/paste must be de-duped by the next reconcile.
    afterZero(() => {
      if (ws.cells().some((entry) => entry.id === cell.id)) syncCell(cell, 'sync');
    });
  };

  const attachCell = (cell: ChartCell): void => {
    if (detachers.has(cell.id)) return;
    const chart = cell.chart;
    const cellOffs: Array<() => void> = [
      chart.on('drawing:edited', ({ id }) => onEdited(cell, id)),
      chart.on('drawing:removed', ({ id }) => onRemoved(cell, id)),
      chart.on('drawing:created', ({ id }) => onCreated(cell, id)),
      chart.on('drawing:click', ({ id, part }) => onClick(cell, id, part)),
      chart.on('drawing:history', () => onHistory(cell)),
      chart.on('drawing:replaced', () => {
        if (muteDepth > 0) return;
        knownCells.delete(cell.id);
        afterZero(() => {
          if (ws.cells().some((entry) => entry.id === cell.id)) syncCell(cell, 'sync');
        });
      }),
      chart.on('market:changed', () => {
        afterZero(() => {
          if (ws.cells().some((entry) => entry.id === cell.id)) syncCell(cell, 'sync');
        });
      }),
    ];
    detachers.set(cell.id, () => {
      for (const off of cellOffs) off();
    });
    syncCell(cell, 'sync');
  };

  for (const cell of ws.cells()) attachCell(cell);

  offs.push(
    ws.on('cell:created', ({ id }) => {
      const cell = ws.cells().find((item) => item.id === id);
      if (cell) attachCell(cell);
    }),
    ws.on('cell:destroyed', ({ id }) => {
      detachers.get(id)?.();
      detachers.delete(id);
      knownCells.delete(id);
    }),
    ws.on('cell:active', ({ id }) => {
      const cell = ws.cells().find((item) => item.id === id);
      if (cell) syncCell(cell, 'sync');
    }),
    subscribeAlertRules(() => {
      // A history pass is the chart winning; a sibling's follow would undo it.
      if (historyDepth > 0) return;
      syncAll('sync');
    }),
  );

  return () => {
    for (const off of offs) off();
    for (const detach of detachers.values()) detach();
    detachers.clear();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    knownCells.clear();
    historyDepth = 0;
  };
}
