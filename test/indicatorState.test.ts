import { describe, expect, it } from 'vitest';
import {
  inputDeltas,
  isSavedIndicatorInstance,
  isStoredScripts,
  pineNeedsReapply,
  savedIndicatorInstanceId,
  savedLibraryId,
} from '../src/lib/indicatorState';

const schema = [
  { key: 'length', defval: 14 },
  { key: 'source', defval: 'close' },
  { key: 'show', defval: true },
];

describe('saved indicator instances', () => {
  it('makes a fresh instance id per add and recognizes legacy ids', () => {
    const first = savedIndicatorInstanceId('test-a');
    const second = savedIndicatorInstanceId('test-a');
    expect(first).not.toBe(second);
    expect(first.startsWith('saved-test-a:')).toBe(true);
    expect(isSavedIndicatorInstance(first, 'test-a')).toBe(true);
    expect(isSavedIndicatorInstance('saved-test-a', 'test-a')).toBe(true);
    expect(isSavedIndicatorInstance(first, 'test-b')).toBe(false);
    expect(savedLibraryId(first)).toBe('test-a');
    expect(savedLibraryId('saved-test-a')).toBe('test-a');
    expect(savedLibraryId('screener-pine')).toBe('');
  });
});

describe('inputDeltas', () => {
  it('writes nothing when every value is the declaration default', () => {
    expect(inputDeltas(schema, { length: 14, source: 'close', show: true })).toBeUndefined();
  });

  it('keeps only the edited keys', () => {
    expect(inputDeltas(schema, { length: 21, source: 'close', show: true })).toEqual({
      length: 21,
    });
  });

  it('keeps false and empty strings as real edits', () => {
    expect(inputDeltas(schema, { length: 14, source: '', show: false })).toEqual({
      source: '',
      show: false,
    });
  });

  it('ignores keys the schema does not declare', () => {
    expect(inputDeltas(schema, { length: 14, source: 'close', show: true, gone: 1 })).toBeUndefined();
  });
});

describe('pineNeedsReapply', () => {
  it('never asks for a reapply when there are no live cells', () => {
    expect(pineNeedsReapply([], false)).toBe(false);
    expect(pineNeedsReapply([], true)).toBe(false);
  });

  it('leaves a single cell that already carries the script alone', () => {
    expect(pineNeedsReapply([true], false)).toBe(false);
    expect(pineNeedsReapply([true], true)).toBe(false);
  });

  it('reapplies when no cell carries the script', () => {
    expect(pineNeedsReapply([false, false], false)).toBe(true);
    expect(pineNeedsReapply([false, false], true)).toBe(true);
  });

  it('accepts one of two cells when only one is required', () => {
    expect(pineNeedsReapply([true, false], false)).toBe(false);
  });

  it('reapplies when `all` is set and a cell is missing it', () => {
    expect(pineNeedsReapply([true, false], true)).toBe(true);
  });

  it('leaves every cell alone when `all` is set and all carry it', () => {
    expect(pineNeedsReapply([true, true], true)).toBe(false);
  });
});

describe('isStoredScripts', () => {
  it('accepts the old source-only payload', () => {
    expect(isStoredScripts([{ id: 'saved-1', name: 'SMC', script: '//@version=6' }])).toBe(true);
  });

  it('accepts inputs, props and hidden', () => {
    expect(
      isStoredScripts([
        {
          id: 'saved-1',
          name: 'SMC',
          script: '//@version=6',
          inputs: { length: 21, show: false },
          props: { precision: 2 },
          hidden: true,
        },
      ]),
    ).toBe(true);
  });

  it('rejects values Vela cannot restore', () => {
    expect(
      isStoredScripts([{ id: 'saved-1', name: 'SMC', script: 'x', inputs: { length: null } }]),
    ).toBe(false);
    expect(
      isStoredScripts([{ id: 'saved-1', name: 'SMC', script: 'x', hidden: 'yes' }]),
    ).toBe(false);
    expect(isStoredScripts([{ id: 'saved-1', name: 'SMC' }])).toBe(false);
  });
});
