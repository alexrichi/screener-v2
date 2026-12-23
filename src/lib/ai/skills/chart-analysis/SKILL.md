---
name: Chart Analysis
description: Read the active chart and its attached chart image to produce a concise, evidence-based analysis covering bias, key levels, momentum and risk scenarios.
---

# Chart Analysis

Analyze only what the active chart and its context actually show. Never invent prices, indicator values or levels.

## Workflow

1. Call `get_chart_context` first to read the symbol, timeframe, layout, loaded bar count, visible window and on-chart indicators.
2. Read the attached chart image before judging price action. When no image is attached, say so and state what the data and indicator names can and cannot prove.
3. Describe market structure from the visible bars: trend direction, range boundaries, swing highs and lows, breaks and retests.
4. Identify key levels visible in the window: support, resistance, prior highs and lows, and the levels price is testing now. Quote only values you can see.
5. Note momentum and indicator evidence from the chart and context, such as RSI, VWAP, volume, moving averages or scripts listed for the cell.
6. Judge price action last, using the structure, levels and momentum established above.
7. State the limits of the image and data: timeframe, visible window, missing bars or indicators that are not on the chart.

## Deliverable

Return a compact structured analysis with these parts:

- **Bias**: directional lean or range, with the structural reason.
- **Levels**: the support and resistance levels that matter now, as visible values.
- **Momentum**: what the chart and on-chart indicators currently show.
- **Risks and scenarios**: what would invalidate the read, and the alternative path.

Keep it short and concrete. Do not paste raw tool JSON, do not claim certainty about future prices and do not present guessed values as chart facts.
