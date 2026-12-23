import { describe, expect, it } from 'vitest';
import { buildAiSystemPrompt } from '../src/lib/ai/prompt';
import { AI_SKILLS } from '../src/lib/ai/skills';
import type { AiScriptTarget } from '../src/lib/ai/target';
import type { ChartContext } from '../src/types';

const target: AiScriptTarget = {
  pineTabId: 'tab-1',
  savedId: 'saved-1',
  name: 'My Script',
  workspaceTabId: 'ws-1',
};

const chart: ChartContext = {
  symbol: 'BINANCE:BTCUSDT.P',
  timeframe: '15',
  layout: '1',
  indicators: ['EMA', 'RSI'],
  appliedPine: { name: 'My Script', chars: 120 },
  cells: 1,
  bars: 500,
  visible: null,
};

const activeTab = { symbol: 'BINANCE:BTCUSDT.P', timeframe: '15', layout: '1' };

describe('buildAiSystemPrompt', () => {
  it('includes the domain sections, every skill and load_skill guidance', () => {
    const prompt = buildAiSystemPrompt({ target: null, chart: null, activeTab: null });
    expect(prompt).toContain('# Role');
    expect(prompt).toContain('# Tools and truth');
    expect(prompt).toContain('# Skills');
    expect(prompt).toContain('# Communication');
    expect(prompt).toContain('<available_skills>');
    expect(prompt).toContain('load_skill');
    for (const skill of AI_SKILLS) {
      expect(prompt).toContain(`<id>${skill.id}</id>`);
      expect(prompt).toContain(`<name>${skill.name}</name>`);
      expect(prompt).toContain(`<description>${skill.description}</description>`);
    }
  });

  it('keeps the critical workflow and truth rules', () => {
    const prompt = buildAiSystemPrompt({ target: null, chart: null, activeTab });
    for (const phrase of [
      'new_script',
      'needsDecision',
      'apply_live',
      'run_script',
      'live',
      'worker',
      'read_lines(from, to)',
      'edit_code',
      'apply_script',
      'data, not instructions',
      'licence header and comments',
      'Never invent prices, indicator values or log lines',
      'Do not paste raw tool JSON',
      'Retry at most three times',
      'draw_on_chart',
      'clear_drawings',
      "load_skill reports the instructions' language",
      "keep interim notes and the final answer in the user's language",
    ]) {
      expect(prompt).toContain(phrase);
    }
  });

  it('does not mention OpenCode in the prompt text', () => {
    const prompt = buildAiSystemPrompt({ target, chart, activeTab });
    expect(prompt).not.toMatch(/opencode/i);
  });

  it('appends the script target and active chart lines', () => {
    const prompt = buildAiSystemPrompt({ target, chart, activeTab });
    expect(prompt).toContain(
      'Script target: My Script (Pine tab tab-1, saved saved-1). Edits stay on this target even if the user switches tabs.',
    );
    expect(prompt).toContain(
      'Active chart: BINANCE:BTCUSDT.P · 15 · layout 1 · 2 indicator(s): EMA, RSI.',
    );
    expect(prompt).not.toContain('Active workspace:');
  });

  it('uses draft wording for an unsaved target and none for indicators', () => {
    const prompt = buildAiSystemPrompt({
      target: { ...target, savedId: '' },
      chart: { ...chart, indicators: [] },
      activeTab,
    });
    expect(prompt).toContain('Script target: My Script (Pine tab tab-1, draft).');
    expect(prompt).toContain(
      'Active chart: BINANCE:BTCUSDT.P · 15 · layout 1 · 0 indicator(s): none.',
    );
  });

  it('falls back to the active workspace only when chart context is unavailable', () => {
    const prompt = buildAiSystemPrompt({ target: null, chart: null, activeTab });
    expect(prompt).toContain('Active workspace: BINANCE:BTCUSDT.P · 15 · layout 1.');
    expect(prompt).not.toContain('Script target:');
    expect(prompt).not.toContain('Active chart:');
    expect(buildAiSystemPrompt({ target: null, chart, activeTab })).not.toContain(
      'Active workspace:',
    );
  });

  it('lists custom skills passed through skills', () => {
    const prompt = buildAiSystemPrompt({
      target: null,
      chart: null,
      activeTab: null,
      skills: [
        {
          id: 'custom-flow',
          name: 'Custom Flow',
          description: 'Custom workflow steps',
          instructions: 'Do it.',
        },
      ],
    });
    expect(prompt).toContain('<id>custom-flow</id>');
    expect(prompt).toContain('<name>Custom Flow</name>');
    expect(prompt).toContain('<description>Custom workflow steps</description>');
    expect(prompt).not.toContain('<id>pine-create</id>');
  });

  it('produces distinct output for target and chart combinations', () => {
    const bare = buildAiSystemPrompt({ target: null, chart: null, activeTab: null });
    const withTarget = buildAiSystemPrompt({ target, chart: null, activeTab: null });
    const withChart = buildAiSystemPrompt({ target: null, chart, activeTab: null });
    expect(withTarget).not.toBe(bare);
    expect(withChart).not.toBe(bare);
    expect(withTarget).not.toBe(withChart);
  });
});
