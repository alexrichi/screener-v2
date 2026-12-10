import { describe, expect, it } from 'vitest';
import { validatePineSource } from '../src/lib/pineCompile';

describe('validatePineSource', () => {
  it('accepts a script that compiles', () => {
    expect(validatePineSource('//@version=6\nindicator("X")\nplot(close)')).toEqual({
      ok: true,
      error: null,
    });
  });

  it('reports the compiler error for a broken script', () => {
    const result = validatePineSource('//@version=6\nindicator("X"\nplot(close)');
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/^Line \d+:/);
  });

  it('rejects an empty source', () => {
    expect(validatePineSource('  \n\t ')).toEqual({
      ok: false,
      error: 'The script is empty',
    });
  });
});
