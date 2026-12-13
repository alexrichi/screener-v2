import { registerLayout } from '@luxalgo/vela/workspace';

/**
 * Vela Pro's "give one chart more room" presets are not part of the open-source
 * layout registry, so the app registers them here. `c1` is always the large
 * slot: a workspace started from a single chart keeps that chart in the main
 * cell when one of these layouts is applied.
 *
 * The picker lists registered bespoke layouts as labeled rows under its grid
 * canvas, next to the built-in `1` / `2h` / `2v` / `4` / `8` presets.
 */
registerLayout({
  id: 'screener-big-left-2',
  label: 'Big left, 2 right',
  cols: [1, 1],
  rows: [1, 1],
  areas: ['main a', 'main b'],
  cells: [
    { id: 'c1', area: 'main' },
    { id: 'c2', area: 'a' },
    { id: 'c3', area: 'b' },
  ],
});

registerLayout({
  id: 'screener-big-left-3',
  label: 'Big left, 3 right',
  cols: [1, 1],
  rows: [1, 1, 1],
  areas: ['main a', 'main b', 'main c'],
  cells: [
    { id: 'c1', area: 'main' },
    { id: 'c2', area: 'a' },
    { id: 'c3', area: 'b' },
    { id: 'c4', area: 'c' },
  ],
});

registerLayout({
  id: 'screener-big-right-2',
  label: '2 left, big right',
  cols: [1, 1],
  rows: [1, 1],
  areas: ['a main', 'b main'],
  cells: [
    { id: 'c1', area: 'main' },
    { id: 'c2', area: 'a' },
    { id: 'c3', area: 'b' },
  ],
});

registerLayout({
  id: 'screener-big-top-2',
  label: 'Big top, 2 below',
  cols: [1, 1],
  rows: [1, 1],
  areas: ['main main', 'a b'],
  cells: [
    { id: 'c1', area: 'main' },
    { id: 'c2', area: 'a' },
    { id: 'c3', area: 'b' },
  ],
});

registerLayout({
  id: 'screener-big-top-3',
  label: 'Big top, 3 below',
  cols: [1, 1, 1],
  rows: [1, 1],
  areas: ['main main main', 'a b c'],
  cells: [
    { id: 'c1', area: 'main' },
    { id: 'c2', area: 'a' },
    { id: 'c3', area: 'b' },
    { id: 'c4', area: 'c' },
  ],
});

registerLayout({
  id: 'screener-big-bottom-2',
  label: '2 top, big below',
  cols: [1, 1],
  rows: [1, 1],
  areas: ['a b', 'main main'],
  cells: [
    { id: 'c1', area: 'main' },
    { id: 'c2', area: 'a' },
    { id: 'c3', area: 'b' },
  ],
});
