import { getToolName, isToolUIPart, type UIMessage } from 'ai';
import type { ChatModelRunResult } from '@assistant-ui/react';

type AssistantPart = NonNullable<ChatModelRunResult['content']>[number];

/**
 * The AI SDK already parses a multi-step run into UIMessage parts (text,
 * reasoning, tool calls). This maps them to assistant-ui's content, so the kit
 * renders provider reasoning collapsed and tools as their cards instead of us
 * rebuilding the stream by hand. Text parts are the assistant's visible step
 * notes and final answer, never collapsed as reasoning.
 */
export function uiPartsToAssistant(parts: UIMessage['parts']): AssistantPart[] {
  const out: AssistantPart[] = [];
  for (const part of parts) {
    if (part.type === 'text') {
      // Interim step notes between tool calls and the final answer stay visible.
      out.push({ type: 'text', text: part.text } as AssistantPart);
    } else if (part.type === 'reasoning') {
      out.push({ type: 'reasoning', text: part.text } as AssistantPart);
    } else if (isToolUIPart(part)) {
      const result =
        part.state === 'output-available'
          ? part.output
          : part.state === 'output-error'
            ? { error: part.errorText }
            : undefined;
      out.push({
        type: 'tool-call',
        toolCallId: part.toolCallId,
        toolName: getToolName(part),
        args: part.input,
        argsText: JSON.stringify(part.input ?? {}),
        ...(result !== undefined ? { result } : {}),
      } as unknown as AssistantPart);
    }
  }
  return out;
}
