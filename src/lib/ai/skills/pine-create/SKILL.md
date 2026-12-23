---
name: Pine Create
description: Create a new Pine v6 indicator or strategy, apply it live to the active chart, verify it with a real run and report only the observed result.
---

# Pine Create

Build the script with the editor tools so the deliverable is the applied chart indicator, not a chat code block.

## Workflow

1. Call `get_chart_context` to confirm the active symbol, timeframe, layout and any indicator already on the chart.
2. Write complete Pine v6 source with a clear `indicator(...)` or `strategy(...)` declaration and the required inputs.
3. Call `new_script` with the source and an optional short title. Never call `apply_script` to create a new script.
4. If `new_script` returns `needsDecision`, stop and ask the user whether to save, discard or cancel the unsaved draft. Then call `new_script` again with the same source and `conflict` set to their answer:
   - `save` keeps the draft in the Library;
   - `discard` drops it and creates the new script;
   - `cancel` aborts the request.
5. After `created: true`, call `apply_live` to put the new code on the active chart in place and keep its settings.
6. Call `run_script` to verify the live chart result. Read both runs: `live` is the truth, including the forming bar; `worker` runs the same engine over sidecar bars with captured logs.
7. When either run fails, inspect the method, stack, logs, warnings, plots and vars, quote the exact failing function or line, make a minimal fix and repeat `apply_live` then `run_script`. Retry at most three times.
8. Never claim the script works unless `apply_live` and the live `run_script` result returned `ok`. Report the actual live result and any caveats.

## Rules

- Preserve any required licence header and existing comments; add no fake tool output.
- Do not paste raw tool JSON into the answer; summarize the result in one or two sentences.
- Keep answers short and in the user's language.
