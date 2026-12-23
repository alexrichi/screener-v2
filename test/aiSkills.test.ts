import { describe, expect, it } from 'vitest';
import {
  AI_SKILLS,
  SKILLS_DOCUMENT_TEMPLATE,
  combinedSkills,
  detectSkillLanguage,
  findSkill,
  parseSkillsDocument,
  slugSkillId,
  uniqueSkillId,
  type AiSkill,
} from '../src/lib/ai/skills';

const customA: AiSkill = {
  id: 'custom-a',
  name: 'Custom A',
  description: 'Does A',
  instructions: 'Do A.',
};

const customB: AiSkill = {
  id: 'custom-b',
  name: 'Custom B',
  description: 'Does B',
  instructions: 'Do B.',
};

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

  it('finds a skill in a supplied list, including custom skills', () => {
    expect(findSkill('  custom-a  ', [customA, customB])?.name).toBe('Custom A');
    expect(findSkill('pine-create', [customA])).toBeUndefined();
    expect(findSkill('custom-a')).toBeUndefined();
  });
});

describe('skill id helpers', () => {
  it('slugs ids to lowercase words separated by single dashes', () => {
    expect(slugSkillId('  My Weird_Name!!  ')).toBe('my-weird-name');
    expect(slugSkillId('A__B')).toBe('a-b');
    expect(slugSkillId('1st')).toBe('1st');
    expect(slugSkillId('---')).toBe('');
    expect(slugSkillId('???')).toBe('');
  });

  it('caps slugs at 48 chars and trims a trailing dash after the cut', () => {
    expect(slugSkillId('a'.repeat(60))).toBe('a'.repeat(48));
    expect(slugSkillId(`${'a'.repeat(47)}-more`)).toBe('a'.repeat(47));
  });

  it('suffixes unique ids with -2, -3 and beyond', () => {
    expect(uniqueSkillId('foo', [])).toBe('foo');
    expect(uniqueSkillId('foo', ['bar'])).toBe('foo');
    expect(uniqueSkillId('foo', ['foo'])).toBe('foo-2');
    expect(uniqueSkillId('foo', ['foo', 'foo-2'])).toBe('foo-3');
  });
});

describe('parseSkillsDocument', () => {
  it('parses multiple blocks and derives unique ids', () => {
    const source = [
      '---',
      'name: First Flow',
      'description: Does first',
      '---',
      'First body.',
      '',
      '---',
      'name: Explicit',
      'id: My Custom ID',
      'description: Uses explicit id',
      '---',
      'Explicit body.',
      '',
      '---',
      'name: Pine Debug',
      'description: Duplicate built-in name',
      '---',
      'Built-in clash body.',
      '',
      '---',
      'name: First Flow',
      'description: Same name again',
      '---',
      'Second first flow body.',
      '',
      '---',
      'name: Привет мир',
      'description: Non latin name',
      '---',
      'Тело инструкции.',
      '',
      '---',
      'name: Другой',
      'description: Second non latin',
      '---',
      'Body.',
    ].join('\n');
    const result = parseSkillsDocument(source);
    expect(result.errors).toEqual([]);
    expect(result.skills).toEqual([
      {
        id: 'first-flow',
        name: 'First Flow',
        description: 'Does first',
        instructions: 'First body.',
      },
      {
        id: 'my-custom-id',
        name: 'Explicit',
        description: 'Uses explicit id',
        instructions: 'Explicit body.',
      },
      {
        id: 'pine-debug-2',
        name: 'Pine Debug',
        description: 'Duplicate built-in name',
        instructions: 'Built-in clash body.',
      },
      {
        id: 'first-flow-2',
        name: 'First Flow',
        description: 'Same name again',
        instructions: 'Second first flow body.',
      },
      {
        id: 'custom',
        name: 'Привет мир',
        description: 'Non latin name',
        instructions: 'Тело инструкции.',
      },
      {
        id: 'custom-2',
        name: 'Другой',
        description: 'Second non latin',
        instructions: 'Body.',
      },
    ]);
  });

  it('unquotes frontmatter values and tolerates BOM and CRLF', () => {
    const source =
      '\uFEFF---\r\n# comment\r\n\r\nname: "Quoted Name"\r\ndescription: \'Quoted desc\'\r\nignored: value\r\n---\r\nBody line.\r\n';
    expect(parseSkillsDocument(source)).toEqual({
      skills: [
        {
          id: 'quoted-name',
          name: 'Quoted Name',
          description: 'Quoted desc',
          instructions: 'Body line.',
        },
      ],
      errors: [],
    });
  });

  it('ignores HTML comments and the document template parses empty', () => {
    expect(parseSkillsDocument(SKILLS_DOCUMENT_TEMPLATE)).toEqual({
      skills: [],
      errors: [],
    });
    expect(parseSkillsDocument('<!-- one line -->')).toEqual({ skills: [], errors: [] });
    const source = [
      '<!-- header',
      'still comment',
      '-->',
      '---',
      'name: Commented Flow',
      'description: Works after comment',
      '---',
      'Body.',
    ].join('\n');
    expect(parseSkillsDocument(source).skills.map((skill) => skill.id)).toEqual([
      'commented-flow',
    ]);
  });

  it('ignores comment lines inside a skill body and does not split on --- inside them', () => {
    const source = [
      '---',
      'name: Body Comments',
      'description: Strip comments from instructions',
      '---',
      'Step one.',
      '<!-- hidden',
      '---',
      'still hidden -->',
      'Step two.',
    ].join('\n');
    expect(parseSkillsDocument(source)).toEqual({
      skills: [
        {
          id: 'body-comments',
          name: 'Body Comments',
          description: 'Strip comments from instructions',
          instructions: 'Step one.\nStep two.',
        },
      ],
      errors: [],
    });
  });

  it('reports an unclosed comment inside a body and keeps the earlier instructions', () => {
    const result = parseSkillsDocument(
      ['---', 'name: Open Comment', 'description: Desc', '---', 'Body', '<!-- never closed'].join(
        '\n',
      ),
    );
    expect(result.errors).toEqual([{ line: 6, message: 'Unclosed comment' }]);
    expect(result.skills).toEqual([
      { id: 'open-comment', name: 'Open Comment', description: 'Desc', instructions: 'Body' },
    ]);
  });

  it('reports unexpected text once per run with 1-based line numbers', () => {
    expect(parseSkillsDocument('hello\nworld\n\nafter blank')).toEqual({
      skills: [],
      errors: [
        { line: 1, message: 'Unexpected text outside a skill block' },
        { line: 4, message: 'Unexpected text outside a skill block' },
      ],
    });
  });

  it('reports unclosed comments, unclosed frontmatter and invalid frontmatter lines', () => {
    expect(parseSkillsDocument('<!-- open\nstill open')).toEqual({
      skills: [],
      errors: [{ line: 1, message: 'Unclosed comment' }],
    });
    expect(parseSkillsDocument('---\nname: Broken\ndescription: Missing end')).toEqual({
      skills: [],
      errors: [{ line: 1, message: 'Unclosed frontmatter' }],
    });
    const invalid = parseSkillsDocument(
      '---\nname: Good\nbroken line\ndescription: Desc\n---\nBody',
    );
    expect(invalid.errors).toEqual([{ line: 3, message: 'Invalid frontmatter line' }]);
    expect(invalid.skills.map((skill) => skill.id)).toEqual(['good']);
  });

  it('reports missing name, description and instructions at the block start line', () => {
    const source = [
      '---',
      'description: No name',
      '---',
      'Body',
      '',
      '---',
      'name: No desc',
      '---',
      'Body',
      '',
      '---',
      'name: No body',
      'description: Empty',
      '---',
    ].join('\n');
    expect(parseSkillsDocument(source)).toEqual({
      skills: [],
      errors: [
        { line: 1, message: 'Missing name' },
        { line: 6, message: 'Missing description' },
        { line: 11, message: 'Missing instructions' },
      ],
    });
  });

  it('returns valid blocks alongside errors', () => {
    const source = [
      '---',
      'name: Good One',
      'description: Valid',
      '---',
      'First body',
      '',
      '---',
      'name: Bad One',
      '---',
      'Bad body',
      '',
      '---',
      'name: Good Two',
      'description: Valid',
      '---',
      'Second body',
    ].join('\n');
    const result = parseSkillsDocument(source);
    expect(result.errors).toEqual([{ line: 7, message: 'Missing description' }]);
    expect(result.skills.map((skill) => skill.id)).toEqual(['good-one', 'good-two']);
  });
});

describe('detectSkillLanguage', () => {
  it('detects English and Russian skills', () => {
    expect(
      detectSkillLanguage({
        name: 'Flow Review',
        description: 'Check volume',
        instructions: 'Focus on trend.',
      }),
    ).toBe('en');
    expect(
      detectSkillLanguage({
        name: 'Разбор потока',
        description: 'Проверь объём',
        instructions: 'Смотри на тренд.',
      }),
    ).toBe('ru');
  });

  it('uses the majority language and returns unknown for a tie or no words', () => {
    expect(
      detectSkillLanguage({
        name: 'Alpha beta',
        description: 'Русский',
        instructions: 'Gamma',
      }),
    ).toBe('en');
    expect(
      detectSkillLanguage({
        name: 'Один два',
        description: 'English',
        instructions: 'три',
      }),
    ).toBe('ru');
    expect(
      detectSkillLanguage({ name: 'One', description: 'Два', instructions: '' }),
    ).toBe('unknown');
    expect(
      detectSkillLanguage({ name: '', description: '', instructions: '123 !!! []' }),
    ).toBe('unknown');
  });
});

describe('custom skill catalog', () => {
  it('combines built-ins first and skips duplicated or malformed custom entries', () => {
    const result = combinedSkills([
      { ...customA, id: 'pine-debug' },
      customA,
      { ...customA, name: 'Duplicate' },
      customB,
      null as unknown as AiSkill,
    ]);
    expect(result.map((skill) => skill.id)).toEqual([
      ...AI_SKILLS.map((skill) => skill.id),
      'custom-a',
      'custom-b',
    ]);
    expect(result[0]).toBe(AI_SKILLS[0]);
    expect(result.at(-2)?.name).toBe('Custom A');
    expect(combinedSkills().map((skill) => skill.id)).toEqual(
      AI_SKILLS.map((skill) => skill.id),
    );
  });
});
