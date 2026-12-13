import { registerWidgetAttachment } from '@luxalgo/vela/plugin';

/**
 * Vela's picker lists registered bespoke layouts as text rows under its grid.
 * The app draws the six asymmetric presets as icon tiles instead: the native
 * rows stay in the DOM (hidden) and carry Vela's own click handler, so this
 * only changes the presentation, not the layout application path.
 *
 * The picker is rebuilt on every open, hence the observer: it re-injects the
 * row when `.vela-lp-presets` changes and leaves it alone otherwise.
 */
interface PresetIcon {
  label: string;
  /** 36 x 24 tile: the large slot at full opacity, the small ones dimmed. */
  icon: string;
}

function rect(x: number, y: number, width: number, height: number, dim = false): string {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="1.6" fill="currentColor"${
    dim ? ' fill-opacity="0.55"' : ''
  }/>`;
}

const PRESETS: PresetIcon[] = [
  {
    label: 'Big left, 2 right',
    icon: rect(0, 0, 22, 24) + rect(24, 0, 12, 11.25, true) + rect(24, 12.75, 12, 11.25, true),
  },
  {
    label: 'Big left, 3 right',
    icon:
      rect(0, 0, 22, 24) +
      rect(24, 0, 12, 7, true) +
      rect(24, 8.5, 12, 7, true) +
      rect(24, 17, 12, 7, true),
  },
  {
    label: '2 left, big right',
    icon: rect(0, 0, 12, 11.25, true) + rect(0, 12.75, 12, 11.25, true) + rect(14, 0, 22, 24),
  },
  {
    label: 'Big top, 2 below',
    icon: rect(0, 0, 36, 11.25) + rect(0, 12.75, 17, 11.25, true) + rect(19, 12.75, 17, 11.25, true),
  },
  {
    label: 'Big top, 3 below',
    icon:
      rect(0, 0, 36, 11.25) +
      rect(0, 12.75, 11, 11.25, true) +
      rect(12.5, 12.75, 11, 11.25, true) +
      rect(25, 12.75, 11, 11.25, true),
  },
  {
    label: '2 top, big below',
    icon: rect(0, 0, 17, 11.25, true) + rect(19, 0, 17, 11.25, true) + rect(0, 12.75, 36, 11.25),
  },
];

function tile(preset: PresetIcon, checked: boolean): HTMLButtonElement {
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
    let decorating = false;

    const decorate = (): void => {
      if (decorating) return;
      const container = host.querySelector<HTMLElement>('.vela-lp-presets');
      if (!container) return;
      const native = Array.from(
        container.querySelectorAll<HTMLButtonElement>('.vela-lp-preset'),
      );
      const byLabel = new Map(native.map((button) => [button.textContent?.trim() ?? '', button]));
      if (!PRESETS.some((preset) => byLabel.has(preset.label))) return;

      const existing = container.querySelector<HTMLElement>('.screener-layout-presets');
      const hidden = native.every((button) => button.style.display === 'none');
      if (existing && hidden) return;

      decorating = true;
      try {
        existing?.remove();
        for (const button of native) button.style.display = 'none';
        const row = document.createElement('div');
        row.className = 'screener-layout-presets';
        for (const preset of PRESETS) {
          const source = byLabel.get(preset.label);
          if (!source) continue;
          const button = tile(preset, source.dataset.checked === '1');
          button.addEventListener('click', () => source.click());
          row.appendChild(button);
        }
        container.appendChild(row);
      } finally {
        decorating = false;
      }
    };

    const observer = new MutationObserver(decorate);
    observer.observe(host, { childList: true, subtree: true });
    decorate();
    return () => observer.disconnect();
  },
});
