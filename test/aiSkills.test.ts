import { describe, expect, it } from 'vitest';
import { AI_SKILLS, findSkill } from '../src/lib/ai/skills';

describe('AI skills', () => {
  it('loads the three bundled skills in order with unique ids', () => {
    expect(AI_SKILLS.map((skill) => skill.id)).toEqual([
      'chart-analysis',
      'pine-create',
      'pine-debug',
    ]);
    expect(new Set(AI_SKILLS.map((skill) => skill.id)).size).toBe(AI_SKILLS.length);
  });

  it('parses name, description and body without the frontmatter', () => {
    for (const skill of AI_SKILLS) {
      expect(skill.name.length).toBeGreaterThan(0);
      expect(skill.description.length).toBeGreaterThan(0);
      expect(skill.instructions.length).toBeGreaterThan(0);
      expect(skill.instructions.startsWith('---')).toBe(false);
      expect(skill.instructions).not.toMatch(/^name:/m);
      expect(skill.instructions).not.toMatch(/^description:/m);
    }
  });

  it('finds a skill by exact id after trimming and returns undefined for unknown ids', () => {
    expect(findSkill('  pine-create  ')?.id).toBe('pine-create');
    expect(findSkill('PINE-CREATE')).toBeUndefined();
    expect(findSkill('unknown')).toBeUndefined();
  });
});
