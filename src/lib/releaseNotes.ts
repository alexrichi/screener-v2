/** Release notes are read from the bundled CHANGELOG.md; nothing is fetched. */
export const RELEASE_NOTES_KEY = 'screener.updates.releaseNotes';
export const SEEN_VERSION_KEY = 'screener.updates.seenVersion';

export interface ReleaseSection {
  version: string;
  body: string;
}

export function getReleaseNotesEnabled(): boolean {
  try {
    const raw = localStorage.getItem(RELEASE_NOTES_KEY);
    return raw === null || (raw !== 'false' && raw !== '0');
  } catch {
    return true;
  }
}

export function setReleaseNotesEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(RELEASE_NOTES_KEY, String(enabled));
  } catch {
    /* storage can be full; the choice applies for this session only */
  }
}

export function getSeenVersion(): string {
  try {
    return localStorage.getItem(SEEN_VERSION_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setSeenVersion(version: string): void {
  try {
    localStorage.setItem(SEEN_VERSION_KEY, version);
  } catch {
    /* storage can be full; the notes may show again next launch */
  }
}

/** `## 0.4.5 - ...`, `## 0.4.3 — ...`, `## [v0.4.5]`, `## v0.4.5`. */
const HEADING =
  /^##\s+\[?v?(\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?)\]?(?:\s|$)/;

function parseVersion(value: string): number[] | null {
  const match = /^\s*\[?v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(value);
  if (!match) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

function normalizeVersion(value: string): string {
  return value.trim().replace(/^\[?v/, '').replace(/\]$/, '');
}

function compareVersions(a: number[], b: number[]): number {
  for (let index = 0; index < 3; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    if (left !== right) return left - right;
  }
  return 0;
}

/** Sections newer than `seen` up to `current`, newest first, capped at three. */
export function changelogSince(
  seen: string,
  current: string,
  changelog: string,
): ReleaseSection[] {
  const currentParts = parseVersion(current);
  if (!currentParts) return [];
  const seenParts = parseVersion(seen);
  const sections: ReleaseSection[] = [];
  let version: string | null = null;
  let body: string[] = [];

  const flush = () => {
    if (!version) return;
    const parts = parseVersion(version);
    if (!parts) return;
    if (seenParts && compareVersions(parts, seenParts) <= 0) return;
    if (compareVersions(parts, currentParts) > 0) return;
    const text = body
      .filter((line) => !/^\s*Commit:\s*/i.test(line))
      .join('\n')
      .trim();
    if (text) sections.push({ version: normalizeVersion(version), body: text });
  };

  for (const line of changelog.split(/\r?\n/)) {
    const match = HEADING.exec(line);
    if (match) {
      flush();
      version = match[1] ?? null;
      body = [];
    } else if (version) {
      body.push(line);
    }
  }
  flush();

  sections.sort((a, b) => {
    const left = parseVersion(a.version);
    const right = parseVersion(b.version);
    if (!left || !right) return 0;
    return compareVersions(right, left);
  });
  return sections.slice(0, 3);
}

export interface WhatsNewDecision {
  show: boolean;
  sections: ReleaseSection[];
  /** Version to record as seen, or null when nothing should be written. */
  mark: string | null;
}

/**
 * Decides whether the What's New modal opens. A first run and a disabled
 * preference only record the current version; a non-semver build (dev) never
 * writes anything.
 */
export function whatsNewDecision(input: {
  seen: string;
  current: string;
  enabled: boolean;
  sections: ReleaseSection[];
}): WhatsNewDecision {
  const current = normalizeVersion(input.current);
  const currentParts = parseVersion(current);
  if (!currentParts) return { show: false, sections: [], mark: null };

  const seen = normalizeVersion(input.seen);
  if (!seen) return { show: false, sections: [], mark: current };

  const seenParts = parseVersion(seen);
  if (seenParts && compareVersions(currentParts, seenParts) === 0) {
    return { show: false, sections: [], mark: null };
  }
  if (!input.enabled) return { show: false, sections: [], mark: current };
  if (input.sections.length === 0) return { show: false, sections: [], mark: current };

  return { show: true, sections: input.sections, mark: current };
}
