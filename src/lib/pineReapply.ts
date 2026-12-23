import type { PineInputValues } from '../types';
import { pineNeedsReapply } from './indicatorState';

export interface PineReapplyRequest {
  script: string;
  name: string;
  all: boolean;
  inputs?: PineInputValues;
  props?: PineInputValues;
}

export interface PineReapplyInput {
  /** The tab's stored applied script; undefined when none is applied. */
  script?: string;
  name?: string;
  /** The tab's All toggle: every live cell must carry the script. */
  all?: boolean;
  inputs?: PineInputValues;
  props?: PineInputValues;
  /** True while the host swaps scripts itself (named-layout apply). */
  swapping: boolean;
  /** Whether each live cell already carries the applied script handle. */
  liveCellsWithPine: readonly boolean[];
  apply: (request: PineReapplyRequest) => Promise<{ count: number }>;
  /** The workspace this call belongs to is still mounted. */
  current: () => boolean;
  /** Remember the source as the last applied script. */
  onApplied: (script: string) => void;
  /** Persist the new workspace state. */
  stateChanged: () => void;
}

/**
 * Reapply the tab's stored Pine script after a layout switch can pool or
 * destroy the cell that carried the app-owned handle. Returns whether an apply
 * was started; the callbacks run once that apply resolves.
 */
export function reapplyAppliedPine(input: PineReapplyInput): boolean {
  const { script } = input;
  if (!input.current() || input.swapping || !script) return false;
  const all = input.all ?? false;
  if (!pineNeedsReapply(input.liveCellsWithPine, all)) return false;
  void input
    .apply({
      script,
      name: input.name ?? 'Screener Pine',
      all,
      inputs: input.inputs,
      props: input.props,
    })
    .then((report) => {
      if (!input.current() || report.count === 0) return;
      input.onApplied(script);
      input.stateChanged();
    });
  return true;
}
