import type { AlertRule, PriceAlertRule } from '../types';
import { sameVelaSymbol } from '../venues/instrument';
import {
  TRADING_LINE_DEFAULT_COLOR,
  TRADING_LINE_TYPE,
  type TradingLineProps,
} from './tradingLine';

/** One trading-line drawing as the planner sees it. */
export interface TradingLineView {
  id: string;
  props: TradingLineProps;
  /** `anchors[0]?.price`. */
  price: number | null;
  visible: boolean;
  text: string | null;
}

export interface TradingLinePlan {
  create: Array<{ ruleId: string; price: number; props: TradingLineProps; text: string }>;
  update: Array<{
    drawingId: string;
    price?: number;
    visible?: boolean;
    props?: TradingLineProps;
    text?: string;
  }>;
  /** Drawing ids. */
  remove: string[];
  /** History mode: the chart is authoritative and the rule takes the line price. */
  follow: Array<{ ruleId: string; price: number }>;
}

function isPriceRuleFor(symbol: string, rule: AlertRule): rule is PriceAlertRule {
  return rule.kind === 'price' && sameVelaSymbol(symbol, rule.target.velaSymbol);
}

function desiredProps(rule: PriceAlertRule, color: string): TradingLineProps {
  return {
    version: 1,
    kind: 'alert',
    refId: rule.id,
    name: rule.name,
    condition: rule.condition,
    color,
  };
}

function sameProps(a: TradingLineProps, b: TradingLineProps): boolean {
  return (
    a.version === b.version &&
    a.kind === b.kind &&
    a.refId === b.refId &&
    a.name === b.name &&
    a.condition === b.condition &&
    a.color === b.color
  );
}

/**
 * Reconcile the price-alert rules of one chart cell with its custom trading
 * lines. Sync mode writes the rule state to the chart; history mode runs after
 * undo or redo, where the chart wins and rules only follow, so nothing is
 * created, updated or removed there.
 *
 * Only `kind: 'alert'` lines are considered; other trading-line kinds are left
 * untouched for a later phase.
 */
export function planAlertLines(input: {
  symbol: string;
  rules: readonly AlertRule[];
  drawings: readonly TradingLineView[];
  mode: 'sync' | 'history';
}): TradingLinePlan {
  const { symbol, rules, drawings, mode } = input;
  const plan: TradingLinePlan = { create: [], update: [], remove: [], follow: [] };

  const alertLines = drawings.filter((drawing) => drawing.props.kind === 'alert');
  const priceRules = new Map<string, PriceAlertRule>();
  for (const rule of rules) {
    if (rule.kind === 'price') priceRules.set(rule.id, rule);
  }

  // The first drawing per refId owns the line; duplicates are pruned in sync.
  const winnerByRef = new Map<string, TradingLineView>();
  const winners = new Set<string>();
  for (const line of alertLines) {
    const refId = line.props.refId;
    const winner = winnerByRef.get(refId);
    if (winner) continue;
    winnerByRef.set(refId, line);
    winners.add(line.id);
  }

  for (const rule of rules) {
    if (rule.kind !== 'price') continue;
    const line = winnerByRef.get(rule.id);
    if (!isPriceRuleFor(symbol, rule)) {
      // The rule is alive for another cell; hide the line here but keep it.
      if (mode === 'sync' && line && line.visible) {
        plan.update.push({ drawingId: line.id, visible: false });
      }
      continue;
    }
    if (mode === 'history') {
      if (line && line.price !== null && line.price !== rule.price) {
        plan.follow.push({ ruleId: rule.id, price: line.price });
      }
      continue;
    }
    const props = desiredProps(rule, line?.props.color || TRADING_LINE_DEFAULT_COLOR);
    const text = rule.name;
    if (!line) {
      if (rule.enabled) {
        plan.create.push({ ruleId: rule.id, price: rule.price, props, text });
      }
      continue;
    }
    const patch: TradingLinePlan['update'][number] = { drawingId: line.id };
    let changed = false;
    if (line.price !== rule.price) {
      patch.price = rule.price;
      changed = true;
    }
    if (line.visible !== rule.enabled) {
      patch.visible = rule.enabled;
      changed = true;
    }
    if (!sameProps(line.props, props)) {
      patch.props = props;
      changed = true;
    }
    if (line.text !== text) {
      patch.text = text;
      changed = true;
    }
    if (changed) plan.update.push(patch);
  }

  if (mode === 'sync') {
    for (const line of alertLines) {
      if (!winners.has(line.id) || !priceRules.has(line.props.refId)) {
        plan.remove.push(line.id);
      }
    }
  }

  return plan;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAlertTradingLine(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.type !== TRADING_LINE_TYPE) return false;
  const props = value.props;
  return isRecord(props) && props.kind === 'alert';
}

/**
 * Drop the alert trading lines from a workspace document before it is saved.
 * Other trading-line kinds stay. Returns the original reference when nothing
 * matches and never mutates the input.
 */
export function stripAlertTradingLinesInState<T>(state: T): T {
  if (!isRecord(state)) return state;
  const charts = state.charts;
  if (!Array.isArray(charts)) return state;

  let chartsChanged = false;
  const nextCharts = charts.map((chart) => {
    if (!isRecord(chart)) return chart;
    const document = chart.drawings;
    if (!isRecord(document)) return chart;
    const items = document.drawings;
    if (!Array.isArray(items)) return chart;

    let changed = false;
    const removedIds = new Set<string>();
    const nextItems = items.filter((item) => {
      if (!isAlertTradingLine(item)) return true;
      changed = true;
      if (isRecord(item) && typeof item.id === 'string') removedIds.add(item.id);
      return false;
    });

    let nextGroups: unknown = document.groups;
    if (Array.isArray(document.groups) && removedIds.size > 0) {
      let groupsChanged = false;
      const filtered: unknown[] = [];
      for (const group of document.groups) {
        if (!isRecord(group) || !Array.isArray(group.ids)) {
          filtered.push(group);
          continue;
        }
        const ids = group.ids;
        const kept = ids.filter(
          (id) => !(typeof id === 'string' && removedIds.has(id)),
        );
        if (kept.length === ids.length) {
          filtered.push(group);
          continue;
        }
        groupsChanged = true;
        if (ids.length > 0 && kept.length === 0) continue;
        filtered.push({ ...group, ids: kept });
      }
      if (groupsChanged) {
        nextGroups = filtered;
        changed = true;
      }
    }

    if (!changed) return chart;
    chartsChanged = true;
    return {
      ...chart,
      drawings: {
        ...document,
        drawings: nextItems,
        ...(nextGroups !== document.groups ? { groups: nextGroups } : {}),
      },
    };
  });

  if (!chartsChanged) return state;
  return { ...state, charts: nextCharts } as unknown as T;
}
