import { registerWidgetAttachment } from '@luxalgo/vela/plugin';
import { LAYOUT_PRESETS } from './layoutPresets';

/**
 * Vela's picker lists registered bespoke layouts as text rows under its grid.
 * The app draws the six asymmetric presets as icon tiles instead: the native
 * rows keep Vela's own click handler, so this only changes the presentation,
 * not the layout application path.
 *
 * The picker is rebuilt on every open, hence the observer: it re-injects the
 * row when `.vela-lp-presets` changes and leaves it alone otherwise.
 */
/** 36 x 24 tile: the large slot at full opacity, the small ones dimmed. */
function rect(x: number, y: number, width: number, height: number, dim = false): string {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="1.6" fill="currentColor"${
    dim ? ' fill-opacity="0.55"' : ''
  }/>`;
}

const ICONS: Record<string, string> = {
  'screener-big-left-2':
    rect(0, 0, 22, 24) + rect(24, 0, 12, 11.25, true) + rect(24, 12.75, 12, 11.25, true),
  'screener-big-left-3':
    rect(0, 0, 22, 24) +
    rect(24, 0, 12, 7, true) +
    rect(24, 8.5, 12, 7, true) +
    rect(24, 17, 12, 7, true),
  'screener-big-right-2':
    rect(0, 0, 12, 11.25, true) + rect(0, 12.75, 12, 11.25, true) + rect(14, 0, 22, 24),
  'screener-big-top-2':
    rect(0, 0, 36, 11.25) + rect(0, 12.75, 17, 11.25, true) + rect(19, 12.75, 17, 11.25, true),
  'screener-big-top-3':
    rect(0, 0, 36, 11.25) +
    rect(0, 12.75, 11, 11.25, true) +
    rect(12.5, 12.75, 11, 11.25, true) +
    rect(25, 12.75, 11, 11.25, true),
  'screener-big-bottom-2':
    rect(0, 0, 17, 11.25, true) + rect(19, 0, 17, 11.25, true) + rect(0, 12.75, 36, 11.25),
};

const PRESETS = LAYOUT_PRESETS.flatMap((preset) => {
  const icon = ICONS[preset.id];
  return icon ? [{ label: preset.label, icon }] : [];
});

function tile(preset: { label: string; icon: string }, checked: boolean): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'screener-layout-preset';
  button.title = preset.label;
  button.setAttribute('aria-label', preset.label);
  if (checked) button.dataset.checked = '1';
  button.innerHTML = `<svg viewBox="0 0 36 24" aria-hidden="true">${preset.icon}</svg>`;
  return button;
}

registerWidgetAttachment({
  id: 'screener-layout-preset-icons',
  mount(ctx) {
    const host = ctx.host;

    const decorate = (): void => {
      const container = host.querySelector<HTMLElement>('.vela-lp-presets');
      if (!container) return;
      const native = Array.from(
        container.querySelectorAll<HTMLButtonElement>('.vela-lp-preset'),
      );
      if (native.length === 0) return;
      const byLabel = new Map(native.map((button) => [button.textContent?.trim() ?? '', button]));

      const row = document.createElement('div');
      row.className = 'screener-layout-presets';
      for (const preset of PRESETS) {
        const source = byLabel.get(preset.label);
        if (!source) continue;
        const button = tile(preset, source.dataset.checked === '1');
        button.addEventListener('click', () => source.click());
        row.appendChild(button);
      }
      if (row.childElementCount > 0) container.replaceChildren(row);
    };

    const observer = new MutationObserver(decorate);
    observer.observe(host, { childList: true, subtree: true });
    decorate();
    return () => observer.disconnect();
  },
});
