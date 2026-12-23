import { describe, expect, it } from 'vitest';
import { emptyRunSummary } from '../src/lib/ai/debugResult';
import type { DrawingRequest } from '../src/lib/ai/drawings';
import { AI_SKILLS } from '../src/lib/ai/skills';
import { createAppTools } from '../src/lib/ai/tools';

const meta = { symbol: 'BINANCE:BTCUSDT.P', timeframe: '15', bars: 3, maxBarsBack: null };

/** Runtimes that do not exercise drawings still need the drawing seam. */
const drawingStubs = {
  drawingTools: () => [],
  listDrawings: () => [],
  drawOnChart: () => ({ created: [], errors: [] }),
  updateDrawing: () => ({ ok: false, error: 'no chart' }),
  removeDrawing: () => ({ ok: false }),
  clearDrawings: () => ({ removed: 0 }),
};

describe('AI tools', () => {
  it('loads a built-in skill by id and lists available ids for an unknown id', async () => {
    const tools = createAppTools({} as never);
    const skill = AI_SKILLS[1];

    await expect(
      tools.load_skill.execute!({ id: skill.id }, {} as never),
    ).resolves.toEqual({
      loaded: true,
      id: skill.id,
      name: skill.name,
      description: skill.description,
      instructions: skill.instructions,
      language: 'en',
    });
    await expect(
      tools.load_skill.execute!({ id: ` ${skill.id} ` }, {} as never),
    ).resolves.toMatchObject({ loaded: true, id: skill.id });
    await expect(
      tools.load_skill.execute!({ id: 'missing-skill' }, {} as never),
    ).resolves.toEqual({
      loaded: false,
      error: 'Unknown skill "missing-skill".',
      available: AI_SKILLS.map((item) => item.id),
    });
  });

  it('loads a custom skill from the runtime skill list with its language', async () => {
    const custom = {
      id: 'my-flow',
      name: 'My Flow',
      description: 'Flow steps',
      instructions: 'Do the flow.',
    };
    const russian = {
      id: 'ru-flow',
      name: 'Разбор потока',
      description: 'Шаги разбора',
      instructions: 'Сделай разбор.',
    };
    const tools = createAppTools({ skills: () => [custom, russian] } as never);

    await expect(
      tools.load_skill.execute!({ id: ' my-flow ' }, {} as never),
    ).resolves.toEqual({
      loaded: true,
      id: custom.id,
      name: custom.name,
      description: custom.description,
      instructions: custom.instructions,
      language: 'en',
    });
    await expect(
      tools.load_skill.execute!({ id: 'ru-flow' }, {} as never),
    ).resolves.toEqual({
      loaded: true,
      id: russian.id,
      name: russian.name,
      description: russian.description,
      instructions: russian.instructions,
      language: 'ru',
    });
    await expect(
      tools.load_skill.execute!({ id: 'missing-skill' }, {} as never),
    ).resolves.toEqual({
      loaded: false,
      error: 'Unknown skill "missing-skill".',
      available: ['my-flow', 'ru-flow'],
    });
  });

  it('passes the requested debug bar to the worker run', async () => {
    const seen: Array<{ source: string; bar?: number }> = [];
    const summary = emptyRunSummary(meta);
    const tools = createAppTools({
      ...drawingStubs,
      target: () => ({
        pineTabId: 'tab',
        savedId: '',
        name: 'Draft',
        workspaceTabId: 'ws',
      }),
      getScript: () => '//@version=6\nindicator("x")\nplot(close)',
      applyScript: () => {},
      newScript: () => ({ created: true }),
      chartContext: () => null,
      runScript: async (source, options) => {
        seen.push({ source, bar: options?.bar });
        return { ok: true, live: summary, worker: summary };
      },
      applyLive: async () => ({ ok: true, charts: 1 }),
    });

    await tools.run_script.execute!({ source: 'plot(open)', bar: 7 }, {} as never);
    expect(seen).toEqual([{ source: 'plot(open)', bar: 7 }]);
  });

  it('returns the compiler-AST outline from get_script', async () => {
    const source = `//@version=6
indicator("x")
f(
  a,
  b) =>
    a + b
plot(f(1, 2))`;
    const tools = createAppTools({
      ...drawingStubs,
      target: () => ({
        pineTabId: 'tab',
        savedId: '',
        name: 'Draft',
        workspaceTabId: 'ws',
      }),
      getScript: () => source,
      applyScript: () => {},
      newScript: () => ({ created: true }),
      chartContext: () => ({
        symbol: 'BINANCE:BTCUSDT.P',
        timeframe: '60',
        layout: '1',
        indicators: ['SMC {WeloTrades}'],
        appliedPine: { name: 'Valid BOS Pullback', chars: 100 },
        cells: 1,
        bars: 500,
        visible: null,
      }),
      runScript: async () => {
        const summary = emptyRunSummary(meta);
        return { ok: true, live: summary, worker: summary };
      },
      applyLive: async () => ({ ok: true, charts: 1 }),
    });

    const result = (await tools.get_script.execute!({}, {} as never)) as {
      scope: string;
      target: { name: string; pineTabId: string };
      appliedPine: { name: string; chars: number } | null;
      outline: Array<{ kind: string; name?: string; line: number }>;
    };
    expect(result.scope).toBe('editor');
    expect(result.target).toMatchObject({ name: 'Draft', pineTabId: 'tab' });
    expect(result.appliedPine).toEqual({ name: 'Valid BOS Pullback', chars: 100 });
    expect(result.outline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'function', name: 'f', line: 3 }),
        expect.objectContaining({ kind: 'plot', name: 'plot' }),
      ]),
    );
  });

  it('forwards the new-script draft decision', async () => {
    const calls: Array<{ source: string; title?: string; conflict?: string }> = [];
    const tools = createAppTools({
      ...drawingStubs,
      target: () => ({
        pineTabId: 'tab',
        savedId: '',
        name: 'Draft',
        workspaceTabId: 'ws',
      }),
      getScript: () => '//@version=6\nindicator("x")\nplot(close)',
      newScript: (input) => {
        calls.push(input);
        return input.conflict
          ? { created: true, chars: input.source.length }
          : {
              created: false,
              needsDecision: true,
              draft: { title: 'Draft', chars: 42, saved: false },
              options: ['save', 'discard', 'cancel'],
            };
      },
      applyScript: () => {},
      chartContext: () => null,
      runScript: async () => {
        const summary = emptyRunSummary(meta);
        return { ok: true, live: summary, worker: summary };
      },
      applyLive: async () => ({ ok: true, charts: 1 }),
    });

    const first = (await tools.new_script.execute!(
      { source: 'plot(close)' },
      {} as never,
    )) as { needsDecision?: boolean };
    expect(first.needsDecision).toBe(true);

    const second = (await tools.new_script.execute!(
      { source: 'plot(close)', conflict: 'save' },
      {} as never,
    )) as { created: boolean };
    expect(second.created).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1].conflict).toBe('save');
  });

  it('forwards native drawing requests', async () => {
    const seen: DrawingRequest[][] = [];
    const tools = createAppTools({
      ...drawingStubs,
      target: () => ({ pineTabId: 'tab', savedId: '', name: 'Draft', workspaceTabId: 'ws' }),
      getScript: () => '',
      applyScript: () => {},
      newScript: () => ({ created: true }),
      chartContext: () => null,
      runScript: async () => {
        const summary = emptyRunSummary(meta);
        return { ok: true, live: summary, worker: summary };
      },
      applyLive: async () => ({ ok: true, charts: 1 }),
      drawOnChart: (requests) => {
        seen.push(requests);
        return { created: ['draw-1'], errors: [] };
      },
    });

    const result = await tools.draw_on_chart.execute!(
      {
        drawings: [
          {
            type: 'trendline',
            points: [
              { time: 1_700_000_000_000, price: 64_000 },
              { time: 1_700_003_600_000, price: 65_000 },
            ],
            text: 'resistance',
          },
        ],
      },
      {} as never,
    );
    expect(result).toEqual({ created: ['draw-1'], errors: [] });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.[0]).toMatchObject({ type: 'trendline', text: 'resistance' });
    expect(seen[0]?.[0]?.points).toHaveLength(2);
  });
});

