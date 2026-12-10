import { describe, expect, it } from 'vitest';
import { savedScriptUpdates, type SavedScriptHandle } from '../src/lib/savedScripts';

const lib1 = '//@version=6\nplot(1)';
const lib2 = '//@version=6\nplot(2)';

function fake(source: string | undefined): SavedScriptHandle & { source?: string } {
  return { source, updateCode: async () => ({ ok: true }) };
}

describe('savedScriptUpdates', () => {
  it('selects stale copies and skips current, unknown, native and empty handles', () => {
    const stale = fake('old');
    const current = fake(lib1);
    const legacy = fake('old');
    const missing = fake('old');
    const pine = fake('old');
    const native = fake(undefined);
    const second = fake('old');

    const updates = savedScriptUpdates(
      [
        { id: 'saved-lib1:inst1', handle: stale },
        { id: 'saved-lib1:inst2', handle: current },
        { id: 'saved-lib1', handle: legacy },
        { id: 'saved-missing:inst', handle: missing },
        { id: 'screener-pine', handle: pine },
        { id: 'rsi', handle: native },
        { id: 'saved-lib2:inst3', handle: null },
        { id: 'saved-lib2:inst4', handle: second },
      ],
      [
        { id: 'lib1', source: lib1 },
        { id: 'lib2', source: lib2 },
      ],
    );

    expect(updates).toHaveLength(3);
    expect(updates[0]!.handle).toBe(stale);
    expect(updates[0]!.source).toBe(lib1);
    expect(updates[1]!.handle).toBe(legacy);
    expect(updates[1]!.source).toBe(lib1);
    expect(updates[2]!.handle).toBe(second);
    expect(updates[2]!.source).toBe(lib2);
  });

  it('returns nothing when the library is empty', () => {
    expect(savedScriptUpdates([{ id: 'saved-lib1:inst1', handle: fake('old') }], [])).toEqual([]);
  });
});
