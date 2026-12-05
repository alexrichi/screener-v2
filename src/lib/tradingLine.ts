import { defineDrawing } from '@luxalgo/vela/plugin';
import type {
  DrawingShape,
  SerializedDrawing,
  ShapeContext,
} from '@luxalgo/vela/plugin';
import type { AlertPriceCondition } from '../types';
import { priceConditionLabel } from './priceAlert';

export const TRADING_LINE_TYPE = 'screener.tradeline';

export type TradingLineKind = 'alert' | 'order' | 'position';

export interface TradingLineProps {
  version: 1;
  kind: TradingLineKind;
  /** Id of the alert (or later order/position) this line mirrors. */
  refId: string;
  name: string;
  condition?: AlertPriceCondition;
  color: string;
}

export const TRADING_LINE_DEFAULT_COLOR = '#38c0fd';

const DEFAULT_PROPS: TradingLineProps = {
  version: 1,
  kind: 'alert',
  refId: '',
  name: '',
  color: TRADING_LINE_DEFAULT_COLOR,
};

const CONDITION_COLOR = '#868a96';
const REMOVE_COLOR = '#ff6b6b';

// Layout of the pill that sits on the line.
const PILL_LEFT = 8;
const PILL_HEIGHT = 20;
const PILL_RADIUS = 4;
const PADDING = 6;
const GAP = 4;
const BELL_SIZE = 12;
const X_SIZE = 9;

const KIND_VALUES: readonly TradingLineKind[] = ['alert', 'order', 'position'];

/**
 * Normalize the props of a serialized drawing at the boundary. Returns null for
 * another drawing type, and for props that cannot describe a trading line.
 */
export function tradingLinePropsOf(drawing: SerializedDrawing): TradingLineProps | null {
  if (drawing.type !== TRADING_LINE_TYPE) return null;
  const raw = drawing.props;
  if (!raw || typeof raw !== 'object') return null;
  const kind = raw.kind;
  if (typeof kind !== 'string' || !KIND_VALUES.includes(kind as TradingLineKind)) return null;
  const condition =
    raw.condition === 'crossing' ||
    raw.condition === 'crossing-up' ||
    raw.condition === 'crossing-down'
      ? raw.condition
      : undefined;
  return {
    version: 1,
    kind: kind as TradingLineKind,
    refId: typeof raw.refId === 'string' ? raw.refId : '',
    name: typeof raw.name === 'string' ? raw.name : '',
    color: typeof raw.color === 'string' && raw.color ? raw.color : TRADING_LINE_DEFAULT_COLOR,
    ...(condition ? { condition } : {}),
  };
}

/** The line's label, shared by the shape painter and later editors. */
export function tradingLineText(props: TradingLineProps): string {
  return props.name;
}

const bellCache = new Map<string, string>();

/**
 * A bell glyph as a cached SVG data URI, colored to match the line. The image
 * shape needs a URL, and every theme change would otherwise rebuild the string.
 */
function bellDataUri(color: string): string {
  const cached = bellCache.get(color);
  if (cached !== undefined) return cached;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="12" height="12" ` +
    `fill="none" stroke="${color}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M6 1.6a2.6 2.6 0 0 0-2.6 2.6v1.9L2.2 8.4h7.6L8.6 6.1V4.2A2.6 2.6 0 0 0 6 1.6Z"/>` +
    `<path d="M5 9.4a1.2 1.2 0 0 0 2 0"/>` +
    `</svg>`;
  const uri = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  bellCache.set(color, uri);
  return uri;
}

let scratch: CanvasRenderingContext2D | null | undefined;
const textWidthCache = new Map<string, number>();

function measure(text: string, weight: number, size: number, font: string): number {
  const key = `${weight}|${size}|${font}|${text}`;
  const cached = textWidthCache.get(key);
  if (cached !== undefined) return cached;
  if (scratch === undefined) {
    scratch =
      typeof document === 'undefined'
        ? null
        : document.createElement('canvas').getContext('2d');
  }
  let width: number;
  if (scratch) {
    scratch.font = `${weight} ${size}px ${font}`;
    width = scratch.measureText(text).width;
  } else {
    // No canvas (Vitest): the same average glyph width the chart's own
    // headless bounds use, so the pill still has a stable layout.
    width = text.length * size * 0.58;
  }
  textWidthCache.set(key, width);
  return width;
}

/**
 * The custom trading line: a full-width level line with the alert's name and
 * condition, and a delete affordance. Alerts are the only wired kind today;
 * order and position levels reuse the same painter.
 */
export function buildTradingLineShapes(
  ctx: ShapeContext<TradingLineProps>,
): DrawingShape[] {
  const anchor = ctx.anchors[0];
  if (!anchor) return [];
  const price = anchor.price;
  const y = ctx.y(price);
  if (!Number.isFinite(y)) return [];

  const props = ctx.props;
  const color = props.color || TRADING_LINE_DEFAULT_COLOR;
  const name = props.name;
  const condition =
    props.kind === 'alert'
      ? priceConditionLabel(props.condition ?? 'crossing')
      : props.name;
  const font = ctx.theme.font;
  const priceText = ctx.price(price);
  const priceW = measure(priceText, 600, 11, font);
  const condW = measure(condition, 500, 11, font);

  const pillW = PADDING * 2 + BELL_SIZE + GAP + priceW + GAP + condW + GAP + X_SIZE;
  const pillX = PILL_LEFT;
  const pillY = y - PILL_HEIGHT / 2;
  const priceX = pillX + PADDING + BELL_SIZE + GAP;
  const conditionX = priceX + priceW + GAP;
  const bellX = pillX + PADDING + BELL_SIZE / 2;
  const removeX = pillX + pillW - PADDING - X_SIZE / 2;
  const hovered = ctx.view.hovered || ctx.view.selected;
  const removing = ctx.view.part === 'remove';

  return [
    {
      // A crisp 1 px dashed level: no glow, so it does not read muddy over
      // candles. The line stays inert; a full-width drag target would steal
      // every hover and press.
      kind: 'line',
      from: [0, y],
      to: [ctx.width, y],
      stroke: { color, width: 1, dash: 'dashed' },
      front: true,
      hit: false,
    },
    {
      kind: 'rect',
      from: [pillX, pillY + 1],
      to: [pillX + pillW, pillY + 1 + PILL_HEIGHT],
      fill: 'rgba(0,0,0,0.28)',
      stroke: null,
      radius: PILL_RADIUS,
      front: true,
      hit: false,
    },
    {
      kind: 'rect',
      from: [pillX, pillY],
      to: [pillX + pillW, pillY + PILL_HEIGHT],
      fill: ctx.theme.background,
      stroke: { color, width: hovered ? 1.5 : 1, dash: 'solid' },
      radius: PILL_RADIUS,
      front: true,
      part: 'body',
      cursor: 'ns-resize',
      tip: name ? `${name} — drag to move, click to edit` : 'Drag to move',
    },
    {
      kind: 'image',
      at: [bellX, y],
      w: BELL_SIZE,
      h: BELL_SIZE,
      src: bellDataUri(color),
      front: true,
      hit: false,
    },
    {
      kind: 'text',
      at: [priceX, y],
      text: priceText,
      baseline: 'middle',
      size: 11,
      bold: true,
      color: ctx.theme.text,
      front: true,
      hit: false,
    },
    {
      kind: 'text',
      at: [conditionX, y],
      text: condition,
      baseline: 'middle',
      size: 11,
      color: CONDITION_COLOR,
      front: true,
      hit: false,
    },
    // A generous hit target; the text hit boxes are estimates in Vela.
    {
      kind: 'rect',
      from: [removeX - 7, y - 7],
      to: [removeX + 7, y + 7],
      fill: ctx.theme.background,
      stroke: null,
      part: 'remove',
      cursor: 'pointer',
      tip: 'Delete alert',
      front: true,
    },
    {
      kind: 'marker',
      at: [removeX, y],
      shape: 'cross',
      size: removing ? 10 : X_SIZE,
      stroke: {
        color: removing ? REMOVE_COLOR : CONDITION_COLOR,
        width: 1.4,
        dash: 'solid',
      },
      part: 'remove',
      hit: false,
      cursor: 'pointer',
      tip: 'Delete alert',
      front: true,
    },
  ];
}

defineDrawing<TradingLineProps>({
  type: TRADING_LINE_TYPE,
  label: 'Trading line',
  toolbar: false,
  settings: [],
  placement: 'click',
  anchors: [{ role: 'level', free: 'y' }],
  style: { lineColor: TRADING_LINE_DEFAULT_COLOR, lineWidth: 1, lineStyle: 'dashed' },
  props: DEFAULT_PROPS,
  timeExtent: 'all',
  autoscale: false,
  // The line is full width, so a body drag only moves its level and keeps the
  // time anchor (which the full-width painter never reads).
  translate: (_dt, dp, orig) => [
    { time: orig[0]?.time ?? Date.now(), price: (orig[0]?.price ?? 0) + dp },
  ],
  valueAt: (_time, d) => d.anchors[0]?.price ?? null,
  // A truthy patch keeps Vela's settings bar closed for a click; the host owns
  // the actual edit/delete through `drawing:click`.
  // ponytail: the empty patch is still one inert undo step. Remove it if Vela
  // ever exposes a non-editing click seam.
  click: () => ({}),
  shapes: (ctx) => buildTradingLineShapes(ctx),
});
