import { describe, expect, it } from 'vitest';
import { changelogSince, whatsNewDecision, type ReleaseSection } from '../src/lib/releaseNotes';

const CHANGELOG = `# Changelog

## 0.4.5 - 2026-12-06
Commit: ca55396

- Five A.
- Five B.

## 0.4.4 — 2026-12-06
Commit: afd6c68

- Four.

## 0.4.3 — 2026-12-04
Commit: c716042

- Three.

## 0.4.2 — 2026-11-27
Commit: 0398c41

- Two.
`;

const VERSIONS = `## v0.5.0-beta.1 — 2026-12-10
Commit: abc1234

- Beta.

## [v0.4.5] - 2026-12-06
Commit: def5678

- Released.
`;

describe('changelogSince', () => {
  it('parses hyphen and em-dash headings', () => {
    const sections = changelogSince('0.4.4', '0.4.5', CHANGELOG);
    expect(sections.map((section) => section.version)).toEqual(['0.4.5']);
  });

  it('slices every version newer than seen, newest first', () => {
    const sections = changelogSince('0.4.2', '0.4.5', CHANGELOG);
    expect(sections.map((section) => section.version)).toEqual(['0.4.5', '0.4.4', '0.4.3']);
  });

  it('drops the Commit line and keeps the body', () => {
    const [section] = changelogSince('0.4.4', '0.4.5', CHANGELOG);
    expect(section?.body).toBe('- Five A.\n- Five B.');
    expect(section?.body).not.toContain('Commit');
  });

  it('keeps working when the current version has no section', () => {
    const sections = changelogSince('0.4.4', '0.4.6', CHANGELOG);
    expect(sections.map((section) => section.version)).toEqual(['0.4.5']);
  });

  it('normalizes a v prefix and a bracketed prerelease heading', () => {
    const sections = changelogSince('0.4.0', '0.5.0', VERSIONS);
    expect(sections.map((section) => section.version)).toEqual(['0.5.0-beta.1', '0.4.5']);
  });

  it('caps the list at three sections', () => {
    const sections = changelogSince('0.0.1', '0.4.5', CHANGELOG);
    expect(sections).toHaveLength(3);
  });
});

describe('whatsNewDecision', () => {
  const sections: ReleaseSection[] = [{ version: '0.4.5', body: '- Five.' }];

  it('records the version on a first run without showing', () => {
    expect(
      whatsNewDecision({ seen: '', current: '0.4.5', enabled: true, sections }),
    ).toEqual({ show: false, sections: [], mark: '0.4.5' });
  });

  it('does nothing for the same version', () => {
    expect(
      whatsNewDecision({ seen: '0.4.5', current: '0.4.5', enabled: true, sections }),
    ).toEqual({ show: false, sections: [], mark: null });
  });

  it('records the version without showing when disabled', () => {
    expect(
      whatsNewDecision({ seen: '0.4.4', current: '0.4.5', enabled: false, sections }),
    ).toEqual({ show: false, sections: [], mark: '0.4.5' });
  });

  it('records the version without showing when there are no sections', () => {
    expect(
      whatsNewDecision({ seen: '0.4.4', current: '0.4.5', enabled: true, sections: [] }),
    ).toEqual({ show: false, sections: [], mark: '0.4.5' });
  });

  it('shows the sections and records the version', () => {
    expect(
      whatsNewDecision({ seen: '0.4.4', current: '0.4.5', enabled: true, sections }),
    ).toEqual({ show: true, sections, mark: '0.4.5' });
  });

  it('never shows or marks a non-semver build', () => {
    expect(
      whatsNewDecision({ seen: '0.4.4', current: 'dev', enabled: true, sections }),
    ).toEqual({ show: false, sections: [], mark: null });
  });
});
