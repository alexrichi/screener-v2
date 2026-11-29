import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { isAllowedExternalUrl } = require('../electron/external-links.cjs') as {
  isAllowedExternalUrl: (url: unknown) => boolean;
};

describe('external links', () => {
  it('allows the partner link and this repository page', () => {
    expect(isAllowedExternalUrl('https://hashhedge.com?fpr=lexx')).toBe(true);
    expect(isAllowedExternalUrl('https://github.com/alexrichi/screener-v2')).toBe(true);
    expect(
      isAllowedExternalUrl('https://github.com/alexrichi/screener-v2/issues/new'),
    ).toBe(true);
    expect(
      isAllowedExternalUrl(
        'https://github.com/alexrichi/screener-v2/blob/main/CHANGELOG.md',
      ),
    ).toBe(true);
  });

  it('rejects other hosts, paths and protocols', () => {
    expect(
      isAllowedExternalUrl('http://github.com/alexrichi/screener-v2/issues/new'),
    ).toBe(false);
    expect(isAllowedExternalUrl('https://github.com/alexrichi/other')).toBe(false);
    expect(isAllowedExternalUrl('https://evil.com/alexrichi/screener-v2')).toBe(false);
    expect(
      isAllowedExternalUrl('https://github.com@evil.com/alexrichi/screener-v2'),
    ).toBe(false);
    expect(isAllowedExternalUrl('not a url')).toBe(false);
    expect(isAllowedExternalUrl(null)).toBe(false);
  });
});
