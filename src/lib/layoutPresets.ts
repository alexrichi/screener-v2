export interface LayoutPreset {
  id: string;
  label: string;
  /** Short badge shown on workspace tabs and in the window title. */
  badge: string;
  cols: number[];
  rows: number[];
  areas: string[];
}

/**
 * Vela Pro's "give one chart more room" presets. The app registers them with
 * Vela's layout registry, draws their picker tiles and labels their tabs from
 * this one table.
 */
export const LAYOUT_PRESETS: LayoutPreset[] = [
  {
    id: 'screener-big-left-2', label: 'Big left, 2 right', badge: 'BL2',
    cols: [1, 1], rows: [1, 1], areas: ['main a', 'main b'],
  },
  {
    id: 'screener-big-left-3', label: 'Big left, 3 right', badge: 'BL3',
    cols: [1, 1], rows: [1, 1, 1], areas: ['main a', 'main b', 'main c'],
  },
  {
    id: 'screener-big-right-2', label: '2 left, big right', badge: 'BR2',
    cols: [1, 1], rows: [1, 1], areas: ['a main', 'b main'],
  },
  {
    id: 'screener-big-top-2', label: 'Big top, 2 below', badge: 'BT2',
    cols: [1, 1], rows: [1, 1], areas: ['main main', 'a b'],
  },
  {
    id: 'screener-big-top-3', label: 'Big top, 3 below', badge: 'BT3',
    cols: [1, 1, 1], rows: [1, 1], areas: ['main main main', 'a b c'],
  },
  {
    id: 'screener-big-bottom-2', label: '2 top, big below', badge: 'BB2',
    cols: [1, 1], rows: [1, 1], areas: ['a b', 'main main'],
  },
];
