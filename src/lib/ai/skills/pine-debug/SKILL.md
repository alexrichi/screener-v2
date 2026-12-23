---
name: Pine Debug
description: Diagnose a failing or misbehaving Pine v6 script with line-range reads, minimal patches, live apply and a live-vs-worker run comparison, then verify the fix.
---

# Pine Debug

Find the real failure, patch only what is needed and prove the fix on the live chart.

## Workflow

1. Call `get_chart_context` to check the applied script and on-chart indicators, then `get_script` to read the editor buffer.
2. For a large script, `get_script` returns an outline with line numbers plus `truncated: true`. Read exact regions with `read_lines(from, to)` and patch them with `edit_code` anchors. Never re-emit the whole file, and never use `apply_script` on a large script.
3. Each `edit_code` patch must quote exact current text that occurs once. Keep changes limited to the lines needed and preserve licence headers and comments.
4. Call `apply_live` after each edit. On failure the previous code keeps running and the error comes back; use that error.
5. Call `run_script` and compare both results: `live` runs the active chart, including the forming bar, and is the truth; `worker` runs the same engine over sidecar bars with captured `log.info/warning/error` lines. When they disagree, say so and debug the live path.
6. Inspect the returned method, stack, logs, warnings, plots, vars, bars and `max_bars_back`. Quote the exact failing function or line instead of guessing, and never invent log lines or values.
7. Apply the smallest fix, verify again, and repeat at most three attempts. If it still fails, report the exact remaining error and what was tried.
8. `run_script` removes its probe; use `apply_live` to keep the verified fix on the chart. Never claim success unless the live `run_script` returned `ok`.

## Rules

- Do not paste raw tool JSON into the answer; summarize the outcome and caveats briefly.
- Keep answers short and in the user's language.
