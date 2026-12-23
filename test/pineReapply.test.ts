import { describe, expect, it, vi } from 'vitest';
import {
  reapplyAppliedPine,
  type PineReapplyInput,
  type PineReapplyRequest,
} from '../src/lib/pineReapply';

const SCRIPT = '//@version=6\nindicator("Test")';

function deferred(): { promise: Promise<{ count: number }>; resolve: (value: { count: number }) => void } {
  let resolve!: (value: { count: number }) => void;
  const promise = new Promise<{ count: number }>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function makeInput(overrides: Partial<PineReapplyInput> = {}) {
  const apply = vi.fn((_request: PineReapplyRequest) => Promise.resolve({ count: 1 }));
  const onApplied = vi.fn<(script: string) => void>();
  const stateChanged = vi.fn<() => void>();
  const input: PineReapplyInput = {
    script: SCRIPT,
    name: 'Test',
    all: false,
    swapping: false,
    liveCellsWithPine: [false],
    apply,
    current: () => true,
    onApplied,
    stateChanged,
    ...overrides,
  };
  return { input, apply, onApplied, stateChanged };
}

describe('reapplyAppliedPine', () => {
  it('does nothing when no script is stored', () => {
    const { input, apply } = makeInput({ script: undefined });
    expect(reapplyAppliedPine(input)).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it('skips a named-layout swap even when cells miss the script', () => {
    const { input, apply } = makeInput({ swapping: true, liveCellsWithPine: [false, false] });
    expect(reapplyAppliedPine(input)).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it('returns false when the workspace is no longer current', () => {
    const { input, apply } = makeInput({ current: () => false });
    expect(reapplyAppliedPine(input)).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it('does nothing when there are no live cells', () => {
    const { input, apply } = makeInput({ liveCellsWithPine: [] });
    expect(reapplyAppliedPine(input)).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it('leaves a single cell that already carries the script alone', () => {
    const { input, apply } = makeInput({ liveCellsWithPine: [true] });
    expect(reapplyAppliedPine(input)).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it('accepts one of two cells when All is off', () => {
    const { input, apply } = makeInput({ liveCellsWithPine: [true, false] });
    expect(reapplyAppliedPine(input)).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it('leaves every cell alone when All is on and all carry the script', () => {
    const { input, apply } = makeInput({ all: true, liveCellsWithPine: [true, true] });
    expect(reapplyAppliedPine(input)).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it('reapplies to every cell when All is on and one is missing it', () => {
    const { input, apply } = makeInput({ all: true, liveCellsWithPine: [true, false] });
    expect(reapplyAppliedPine(input)).toBe(true);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0]?.[0].all).toBe(true);
  });

  it('applies once with the stored script, name, inputs and props', () => {
    const inputs = { length: 21 };
    const props = { precision: 2 };
    const { input, apply } = makeInput({
      all: true,
      liveCellsWithPine: [false, false],
      inputs,
      props,
    });
    expect(reapplyAppliedPine(input)).toBe(true);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith({
      script: SCRIPT,
      name: 'Test',
      all: true,
      inputs,
      props,
    });
  });

  it('falls back to the default name when none is stored', () => {
    const { input, apply } = makeInput({ name: undefined, liveCellsWithPine: [false] });
    expect(reapplyAppliedPine(input)).toBe(true);
    expect(apply).toHaveBeenCalledWith({
      script: SCRIPT,
      name: 'Screener Pine',
      all: false,
      inputs: undefined,
      props: undefined,
    });
  });

  it('records and persists the script only when at least one cell applied', async () => {
    const pending = deferred();
    const apply = vi.fn(() => pending.promise);
    const { input, onApplied, stateChanged } = makeInput({ apply });
    expect(reapplyAppliedPine(input)).toBe(true);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(onApplied).not.toHaveBeenCalled();
    pending.resolve({ count: 1 });
    await pending.promise;
    await Promise.resolve();
    expect(onApplied).toHaveBeenCalledWith(SCRIPT);
    expect(stateChanged).toHaveBeenCalledTimes(1);
  });

  it('calls neither callback when no cell applied', async () => {
    const { input, onApplied, stateChanged } = makeInput({
      apply: () => Promise.resolve({ count: 0 }),
    });
    expect(reapplyAppliedPine(input)).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(onApplied).not.toHaveBeenCalled();
    expect(stateChanged).not.toHaveBeenCalled();
  });

  it('calls neither callback when the workspace goes stale while applying', async () => {
    const pending = deferred();
    let mounted = true;
    const { input, onApplied, stateChanged } = makeInput({
      apply: () => pending.promise,
      current: () => mounted,
    });
    expect(reapplyAppliedPine(input)).toBe(true);
    mounted = false;
    pending.resolve({ count: 1 });
    await pending.promise;
    await Promise.resolve();
    expect(onApplied).not.toHaveBeenCalled();
    expect(stateChanged).not.toHaveBeenCalled();
  });
});
