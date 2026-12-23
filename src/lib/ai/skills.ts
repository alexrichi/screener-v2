import chartAnalysis from './skills/chart-analysis/SKILL.md?raw';
import pineCreate from './skills/pine-create/SKILL.md?raw';
import pineDebug from './skills/pine-debug/SKILL.md?raw';

export interface AiSkill {
  id: string;
  name: string;
  description: string;
  instructions: string;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;

function unquote(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function parseSkill(id: string, raw: string): AiSkill {
  const match = FRONTMATTER.exec(raw.replace(/^\uFEFF/, ''));
  if (!match) {
    throw new Error(`Skill "${id}" needs YAML frontmatter delimited by ---`);
  }
  const fields: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const colon = line.indexOf(':');
    if (colon === -1) {
      throw new Error(`Skill "${id}" has an invalid frontmatter line: ${line}`);
    }
    const key = line.slice(0, colon).trim();
    fields[key] = unquote(line.slice(colon + 1).trim());
  }
  const name = fields.name?.trim();
  const description = fields.description?.trim();
  const instructions = match[2].trim();
  if (!name) throw new Error(`Skill "${id}" is missing a name`);
  if (!description) throw new Error(`Skill "${id}" is missing a description`);
  if (!instructions) throw new Error(`Skill "${id}" is missing its instructions`);
  return { id, name, description, instructions };
}

const SKILL_SOURCES: Array<[string, string]> = [
  ['chart-analysis', chartAnalysis],
  ['pine-create', pineCreate],
  ['pine-debug', pineDebug],
];

export const AI_SKILLS: AiSkill[] = SKILL_SOURCES.map(([id, raw]) => parseSkill(id, raw));

export function findSkill(id: string): AiSkill | undefined {
  const trimmed = id.trim();
  return AI_SKILLS.find((skill) => skill.id === trimmed);
}
