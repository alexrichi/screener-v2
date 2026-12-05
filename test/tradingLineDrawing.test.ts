import { describe, expect, it } from 'vitest';
import type { ShapeContext } from '@luxalgo/vela/plugin';
import {
  buildTradingLineShapes,
  type TradingLineProps,
} from '../src/lib/tradingLine';

interface FakeContext {
  anchors: Array<{ time: number; price: number }>;
  props: TradingLineProps;
  width: number;
  y: (price: number) => number;
  price: (price: number) => string;
  view: {
    selected: boolean;
    hovered: boolean;
    part: string | null;
    placing: boolean;
  };
  theme: {
    font: string;
    background: string;
    text: string;
    up: string;
    down: string;
  };
}

const PROPS: TradingLineProps = {
  version: 1,
  kind: 'alert',
  refId: 'rule-1',
  name: 'BTC level',
  condition: 'crossing',
  color: '#38c0fd',
};

function context(overrides: Partial<FakeContext> = {}): ShapeContext<TradingLineProps> {
  const fake: FakeContext = {
    anchors: [{ time: 0, price: 100 }],
    props: PROPS,
    width: 800,
    y: (price) => 500 - price,
    price: (price) => String(price),
    view: { selected: false, hovered: false, part: null, placing: false },
    theme: {
      font: 'sans-serif',
      background: '#151619',
      text: '#d1d4dc',
      up: '#0f0',
      down: '#f00',
    },
    ...overrides,
  };
  return fake as unknown as ShapeContext<TradingLineProps>;
}

describe('buildTradingLineShapes', () => {
  it('paints one crisp inert full-width level line', () => {
    const shapes = buildTradingLineShapes(context());
    const lines = shapes.filter((shape) => shape.kind === 'line');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      kind: 'line',
      from: [0, 400],
      to: [800, 400],
      stroke: { color: '#38c0fd', width: 1, dash: 'dashed' },
      front: true,
      hit: false,
    });
    expect(lines[0] && 'part' in lines[0] ? lines[0].part : undefined).toBeUndefined();
  });

  it('paints a pill with the alert name as its tip', () => {
    const shapes = buildTradingLineShapes(context());
    expect(shapes.find((shape) => shape.kind === 'rect' && shape.part === 'body')).toMatchObject({
      kind: 'rect',
      fill: '#151619',
      stroke: { color: '#38c0fd', width: 1, dash: 'solid' },
      radius: 4,
      front: true,
      cursor: 'ns-resize',
      tip: 'BTC level — drag to move, click to edit',
    });
  });

  it('paints an unstroked shadow under the pill', () => {
    const shapes = buildTradingLineShapes(context());
    const shadow = shapes.find(
      (shape) => shape.kind === 'rect' && shape.fill === 'rgba(0,0,0,0.28)',
    );
    expect(shadow).toMatchObject({ kind: 'rect', stroke: null, front: true, hit: false });
  });

  it('paints a bell image', () => {
    const shapes = buildTradingLineShapes(context());
    const bell = shapes.find((shape) => shape.kind === 'image');
    expect(bell).toMatchObject({ kind: 'image', w: 12, h: 12, front: true, hit: false });
    expect(bell?.kind === 'image' ? bell.src : '').toMatch(/^data:image\/svg\+xml,/);
  });

  it('paints the price and condition texts', () => {
    const shapes = buildTradingLineShapes(context());
    expect(shapes.find((shape) => shape.kind === 'text' && shape.text === '100')).toMatchObject({
      kind: 'text',
      baseline: 'middle',
      size: 11,
      bold: true,
      color: '#d1d4dc',
      front: true,
      hit: false,
    });
    expect(
      shapes.find((shape) => shape.kind === 'text' && shape.text === 'Crossing'),
    ).toMatchObject({
      kind: 'text',
      baseline: 'middle',
      size: 11,
      color: '#868a96',
      front: true,
      hit: false,
    });
  });

  it('paints a delete marker', () => {
    const shapes = buildTradingLineShapes(context());
    expect(shapes.find((shape) => shape.kind === 'marker' && shape.part === 'remove')).toMatchObject({
      kind: 'marker',
      shape: 'cross',
      size: 9,
      stroke: { color: '#868a96', width: 1.4, dash: 'solid' },
      part: 'remove',
      cursor: 'pointer',
      tip: 'Delete alert',
      front: true,
    });
  });

  it('paints every shape in front and keeps the texts out of hit-testing', () => {
    const shapes = buildTradingLineShapes(context());
    expect(shapes.every((shape) => shape.kind !== 'tag' && shape.front === true)).toBe(true);
    expect(shapes.filter((shape) => shape.kind === 'text').every((shape) => shape.hit === false)).toBe(
      true,
    );
  });

  it('turns the delete marker red while its part is hovered', () => {
    const shapes = buildTradingLineShapes(
      context({ view: { selected: false, hovered: true, part: 'remove', placing: false } }),
    );
    expect(shapes.find((shape) => shape.kind === 'marker' && shape.part === 'remove')).toMatchObject({
      size: 10,
      stroke: { color: '#ff6b6b', width: 1.4, dash: 'solid' },
    });
  });

  it('lets the props drive the pill tip and condition text', () => {
    const shapes = buildTradingLineShapes(
      context({ props: { ...PROPS, name: 'My alert', condition: 'crossing-up' } }),
    );
    expect(shapes.find((shape) => shape.kind === 'rect' && shape.part === 'body')).toMatchObject({
      tip: 'My alert — drag to move, click to edit',
    });
    expect(
      shapes.find((shape) => shape.kind === 'text' && shape.text === 'Crossing Up'),
    ).toBeTruthy();
  });
});

