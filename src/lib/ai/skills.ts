import chartAnalysis from './skills/chart-analysis/SKILL.md?raw';
import pineCreate from './skills/pine-create/SKILL.md?raw';
import pineDebug from './skills/pine-debug/SKILL.md?raw';

export interface AiSkill {
  id: string;
  name: string;
  description: string;
  instructions: string;
}

export interface SkillDocumentError {
  line: number;
  message: string;
}

export interface ParsedSkillsDocument {
  skills: AiSkill[];
  errors: SkillDocumentError[];
}

export type SkillLanguage = 'ru' | 'en' | 'unknown';

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;
const SKILL_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

function unquote(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

interface ParsedSkillFile {
  fields: Record<string, string>;
  instructions: string;
}

function parseSkillFile(prefix: string, raw: string): ParsedSkillFile {
  const match = FRONTMATTER.exec(raw.replace(/^\uFEFF/, ''));
  if (!match) {
    throw new Error(`${prefix} needs YAML frontmatter delimited by ---`);
  }
  const fields: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const colon = line.indexOf(':');
    if (colon === -1) {
      throw new Error(`${prefix} has an invalid frontmatter line: ${line}`);
    }
    const key = line.slice(0, colon).trim();
    fields[key] = unquote(line.slice(colon + 1).trim());
  }
  return { fields, instructions: match[2].trim() };
}

function readSkillFields(
  prefix: string,
  fields: Record<string, string>,
  instructions: string,
): { name: string; description: string; instructions: string } {
  const name = fields.name?.trim();
  const description = fields.description?.trim();
  if (!name) throw new Error(`${prefix} is missing a name`);
  if (!description) throw new Error(`${prefix} is missing a description`);
  if (!instructions) throw new Error(`${prefix} is missing its instructions`);
  return { name, description, instructions };
}

function parseSkill(id: string, raw: string): AiSkill {
  const prefix = `Skill "${id}"`;
  const parsed = parseSkillFile(prefix, raw);
  return { id, ...readSkillFields(prefix, parsed.fields, parsed.instructions) };
}

const SKILL_SOURCES: Array<[string, string]> = [
  ['chart-analysis', chartAnalysis],
  ['pine-create', pineCreate],
  ['pine-debug', pineDebug],
];

export const AI_SKILLS: AiSkill[] = SKILL_SOURCES.map(([id, raw]) => parseSkill(id, raw));

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isSkillRecord(value: unknown): value is AiSkill {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    SKILL_ID_PATTERN.test(item.id) &&
    isNonEmptyString(item.name) &&
    isNonEmptyString(item.description) &&
    isNonEmptyString(item.instructions)
  );
}

export function slugSkillId(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

export function uniqueSkillId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

export const SKILLS_DOCUMENT_TEMPLATE = `<!--
Custom skills for the AI assistant.

Each skill is one Markdown block: YAML frontmatter with name and description
(optional id) between --- lines, then the instructions body. A line containing
only --- starts a block or separates skills.

Example:

---
# id: my-skill
name: My Skill
description: One line on when to use this skill.
---
Instructions the assistant follows after it loads this skill.

Comment lines starting with <!-- are ignored. Clear the editor and apply to
remove custom skills.
-->`;

/** Index after the line holding the closing `-->`, or null when unclosed. */
function commentEnd(lines: readonly string[], start: number): number | null {
  let end = start;
  while (end < lines.length) {
    const current = lines[end] ?? '';
    const from = end === start ? current.indexOf('<!--') + 4 : 0;
    if (current.indexOf('-->', from) !== -1) return end + 1;
    end += 1;
  }
  return null;
}

export function parseSkillsDocument(source: string): ParsedSkillsDocument {
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  const skills: AiSkill[] = [];
  const errors: SkillDocumentError[] = [];
  const taken = new Set(AI_SKILLS.map((skill) => skill.id));
  let i = 0;
  let skippingText = false;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (skippingText) {
      if (trimmed === '') {
        skippingText = false;
        i += 1;
        continue;
      }
      if (trimmed !== '---' && !trimmed.startsWith('<!--')) {
        i += 1;
        continue;
      }
      skippingText = false;
    }

    if (trimmed === '') {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('<!--')) {
      const next = commentEnd(lines, i);
      if (next === null) {
        errors.push({ line: i + 1, message: 'Unclosed comment' });
        break;
      }
      i = next;
      continue;
    }

    if (trimmed !== '---') {
      errors.push({ line: i + 1, message: 'Unexpected text outside a skill block' });
      skippingText = true;
      i += 1;
      continue;
    }

    const blockStart = i + 1;
    let j = i + 1;
    const fields: Record<string, string> = {};
    let closed = false;
    while (j < lines.length) {
      const fmLine = lines[j] ?? '';
      if (fmLine.trim() === '---') {
        closed = true;
        break;
      }
      const fmTrim = fmLine.trim();
      if (fmTrim && !fmTrim.startsWith('#')) {
        const colon = fmLine.indexOf(':');
        if (colon === -1) {
          errors.push({ line: j + 1, message: 'Invalid frontmatter line' });
        } else {
          const key = fmLine.slice(0, colon).trim();
          fields[key] = unquote(fmLine.slice(colon + 1).trim());
        }
      }
      j += 1;
    }
    if (!closed) {
      errors.push({ line: blockStart, message: 'Unclosed frontmatter' });
      break;
    }

    const bodyStart = j + 1;
    let k = bodyStart;
    const bodyLines: string[] = [];
    while (k < lines.length) {
      const bodyLine = lines[k] ?? '';
      const bodyTrim = bodyLine.trim();
      if (bodyTrim === '---') break;
      if (bodyTrim.startsWith('<!--')) {
        const next = commentEnd(lines, k);
        if (next === null) {
          errors.push({ line: k + 1, message: 'Unclosed comment' });
          k = lines.length;
          break;
        }
        k = next;
        continue;
      }
      bodyLines.push(bodyLine);
      k += 1;
    }
    const instructions = bodyLines.join('\n').trim();
    const name = fields.name?.trim() ?? '';
    const description = fields.description?.trim() ?? '';
    if (!name) errors.push({ line: blockStart, message: 'Missing name' });
    if (!description) errors.push({ line: blockStart, message: 'Missing description' });
    if (!instructions) errors.push({ line: blockStart, message: 'Missing instructions' });
    if (name && description && instructions) {
      const base = slugSkillId(fields.id ?? '') || slugSkillId(name) || 'custom';
      const id = uniqueSkillId(base, taken);
      taken.add(id);
      skills.push({ id, name, description, instructions });
    }
    i = k;
  }

  return { skills, errors };
}

export function detectSkillLanguage(
  skill: Pick<AiSkill, 'name' | 'description' | 'instructions'>,
): SkillLanguage {
  const words = `${skill.name}\n${skill.description}\n${skill.instructions}`.match(
    /\p{L}+/gu,
  ) ?? [];
  let cyr = 0;
  let lat = 0;
  for (const word of words) {
    if (/^[\u0400-\u04FF]+$/.test(word)) cyr += 1;
    else if (/^[A-Za-z]+$/.test(word)) lat += 1;
  }
  if (cyr === 0 && lat === 0) return 'unknown';
  if (cyr > lat) return 'ru';
  if (lat > cyr) return 'en';
  return 'unknown';
}

export function combinedSkills(custom: readonly AiSkill[] = []): AiSkill[] {
  const skills = [...AI_SKILLS];
  const seen = new Set(skills.map((skill) => skill.id));
  for (const entry of custom) {
    if (!isSkillRecord(entry) || seen.has(entry.id)) continue;
    seen.add(entry.id);
    skills.push(entry);
  }
  return skills;
}

export function findSkill(
  id: string,
  skills: readonly AiSkill[] = AI_SKILLS,
): AiSkill | undefined {
  const trimmed = id.trim();
  return skills.find((skill) => isSkillRecord(skill) && skill.id === trimmed);
}
