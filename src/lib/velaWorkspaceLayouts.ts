import { registerLayout } from '@luxalgo/vela/workspace';
import { LAYOUT_PRESETS } from './layoutPresets';

/**
 * Vela Pro's "give one chart more room" presets are not part of the open-source
 * layout registry, so the app registers them here. `c1` is always the large
 * slot: a workspace started from a single chart keeps that chart in the main
 * cell when one of these layouts is applied.
 *
 * The picker lists registered bespoke layouts under its grid canvas, next to
 * the built-in `1` / `2h` / `2v` / `4` / `8` presets.
 */
function cellsFrom(areas: string[]): Array<{ id: string; area: string }> {
  const names = [...new Set(areas.join(' ').split(' ').filter(Boolean))];
  const main = names.indexOf('main');
  if (main > 0) names.splice(0, 0, ...names.splice(main, 1));
  return names.map((area, index) => ({ id: `c${index + 1}`, area }));
}

for (const preset of LAYOUT_PRESETS) {
  registerLayout({
    id: preset.id,
    label: preset.label,
    cols: preset.cols,
    rows: preset.rows,
    areas: preset.areas,
    cells: cellsFrom(preset.areas),
  });
}
