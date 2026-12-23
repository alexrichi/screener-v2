import { describe, expect, it } from 'vitest';
import type { UIMessage } from 'ai';
import { uiPartsToAssistant } from '../src/lib/ai/uiParts';

function parts(values: unknown[]): UIMessage['parts'] {
  return values as UIMessage['parts'];
}

describe('uiPartsToAssistant', () => {
  it('keeps interim text visible and collapses only provider reasoning', () => {
    const out = uiPartsToAssistant(
      parts([
        { type: 'text', text: 'Смотрю код.' },
        { type: 'reasoning', text: 'Ищу FVG.' },
        {
          type: 'tool-get_script',
          toolCallId: 'call-1',
          state: 'output-available',
          input: { from: 1 },
          output: { chars: 10 },
        },
        { type: 'text', text: 'Готово.' },
      ]),
    );

    expect(out).toEqual([
      { type: 'text', text: 'Смотрю код.' },
      { type: 'reasoning', text: 'Ищу FVG.' },
      {
        type: 'tool-call',
        toolCallId: 'call-1',
        toolName: 'get_script',
        args: { from: 1 },
        argsText: '{"from":1}',
        result: { chars: 10 },
      },
      { type: 'text', text: 'Готово.' },
    ]);
  });

  it('keeps every interim note visible across a script edit and run sequence', () => {
    const out = uiPartsToAssistant(
      parts([
        { type: 'reasoning', text: 'Сначала посмотрю текущий скрипт.' },
        { type: 'text', text: 'Открываю скрипт.' },
        {
          type: 'tool-get_script',
          toolCallId: 'call-1',
          state: 'output-available',
          input: {},
          output: { chars: 120 },
        },
        { type: 'text', text: 'Применяю правку.' },
        {
          type: 'tool-edit_code',
          toolCallId: 'call-2',
          state: 'output-available',
          input: { patches: [] },
          output: { applied: true },
        },
        {
          type: 'tool-apply_live',
          toolCallId: 'call-3',
          state: 'output-available',
          input: {},
          output: { ok: true },
        },
        { type: 'text', text: 'Проверяю результат.' },
        {
          type: 'tool-run_script',
          toolCallId: 'call-4',
          state: 'output-available',
          input: {},
          output: { ok: true },
        },
        { type: 'text', text: 'Готово: линия нарисована.' },
      ]),
    );

    const texts = out.filter((part) => part.type === 'text');
    expect(texts).toEqual([
      { type: 'text', text: 'Открываю скрипт.' },
      { type: 'text', text: 'Применяю правку.' },
      { type: 'text', text: 'Проверяю результат.' },
      { type: 'text', text: 'Готово: линия нарисована.' },
    ]);
    expect(out.filter((part) => part.type === 'reasoning')).toEqual([
      { type: 'reasoning', text: 'Сначала посмотрю текущий скрипт.' },
    ]);
    expect(
      out.filter((part) => part.type === 'tool-call').map((part) => part.toolName),
    ).toEqual(['get_script', 'edit_code', 'apply_live', 'run_script']);
    expect(
      out.filter((part) => part.type === 'tool-call').map((part) => part.result),
    ).toEqual([
      { chars: 120 },
      { applied: true },
      { ok: true },
      { ok: true },
    ]);
    expect(out.map((part) => part.type)).toEqual([
      'reasoning',
      'text',
      'tool-call',
      'text',
      'tool-call',
      'tool-call',
      'text',
      'tool-call',
      'text',
    ]);
  });

  it('keeps text when the run had no tools', () => {
    expect(
      uiPartsToAssistant(
        parts([
          { type: 'text', text: 'Первый абзац.' },
          { type: 'text', text: 'Второй абзац.' },
        ]),
      ),
    ).toEqual([
      { type: 'text', text: 'Первый абзац.' },
      { type: 'text', text: 'Второй абзац.' },
    ]);
  });

  it('turns a failed tool part into an error result', () => {
    const [tool] = uiPartsToAssistant(
      parts([
        {
          type: 'tool-run_script',
          toolCallId: 'call-2',
          state: 'output-error',
          input: { source: 'x' },
          errorText: 'boom',
        },
      ]),
    );

    expect(tool).toMatchObject({
      type: 'tool-call',
      toolName: 'run_script',
      result: { error: 'boom' },
    });
  });

  it('skips parts the kit does not render', () => {
    expect(
      uiPartsToAssistant(
        parts([
          { type: 'source-url', sourceId: 's', url: 'https://example.com', title: 'x' },
          { type: 'text', text: 'answer' },
        ]),
      ),
    ).toEqual([{ type: 'text', text: 'answer' }]);
  });
});
