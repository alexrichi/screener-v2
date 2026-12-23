# Changelog

The app follows the semver in `package.json`. About shows that version next to
the build stamp; the updater compares only the version.

## 0.6.1 - 2026-12-24
Commit: 887e7ce

- Custom AI skills can be written and edited in the app: Settings → AI
  assistant's `Load skills…` button opens a lazy Monaco Markdown editor for one
  skills document (a YAML frontmatter block per skill with `name`,
  `description`, optional `id` and the instructions; comment lines starting
  with `<!--` are ignored). The document survives reloads, syncs across
  windows, and validates live with line-numbered errors that keep `Load skills`
  disabled until it parses; ids derive from `id`, the name slug or `custom`
  and never collide with built-ins or earlier blocks.
- Custom skills join the built-in `chart-analysis`, `pine-create` and
  `pine-debug` skills in `<available_skills>` and resolve through `load_skill`,
  which also reports the detected language of the instructions. The assistant
  follows a skill's workflow by meaning while keeping interim notes and the
  final answer in the user's language. `monaco-editor` is now a direct
  dependency shared with the Pine editor through Vite dedupe, the Pine editor
  theme is restored after the dialog closes, and README, README.ru, AGENTS and
  `THIRD_PARTY_NOTICES.md` were updated.

## 0.6.0 - 2026-12-23
Commit: a96532e

- The Order flow DOM draws proportional background histograms in the `Bid`,
  `Ask`, `Delta` and `Volume` cells in the displayed base or quote unit;
  `Bid` and `Ask` share one scale, `Delta` and `Volume` use their own, and
  bars cap at 97% so adjacent columns keep a gap. The `Volume` column stays
  optional.
- AI step summaries between tool calls stay visible instead of collapsing
  into Thought; only provider reasoning stays folded, and tool runs still
  show as compact `Used N <tools>` groups.
- The AI prompt moved into a tested builder with concise interim notes and
  self-contained final answers, plus built-in `chart-analysis`,
  `pine-create` and `pine-debug` skills loaded on demand through
  `load_skill`. `THIRD_PARTY_NOTICES.md` collects the third-party notices
  and MIT attributions; README, CONTRIBUTING and AGENTS were updated.
- The applied Pine script stays on the chart when a layout switch hides the
  cell that carried it (for example 2×1 → 1×1 while another cell is active).
  On a layout change the host re-applies the stored script to the live active
  cell, or to every live cell when `All` is on; named-layout swaps and manual
  removal still clear it. An AI run that is still working when the cell or
  layout changes finishes on the live active chart, and Pine editor tabs and
  Library scripts are kept. The re-apply flow lives in `lib/pineReapply.ts`
  with unit tests.

## 0.5.4 - 2026-12-21
Commit: 16d60e3

- The open drawing quick toolbar re-themes in place when the app switches
  between dark and light, so it no longer stays dark over a light chart.
- The chart's hover control clusters (pane controls at the top-right and the
  cell controls at the bottom-center) use the elevated theme surface and
  border tokens instead of a fixed dark scrim; their icons stay readable in
  light and dark themes.

## 0.5.3 - 2026-12-20
Commit: c557857

- Pine point-shape labels (`label.new` and `plotshape`/`plotchar` with arrow,
  triangle, circle, diamond and other point styles) keep their text outside
  the marker: above the icon for `abovebar`/`bottom` locations and below it
  for `belowbar`/`top`/`price`, with the whole multi-line text block clear of
  the marker.
- `arrowup`/`arrowdown` labels draw as arrows with a stem and head instead of
  triangles, matching candle-pattern indicators such as Candlestick Patterns
  Identified.

## 0.5.2 - 2026-12-13
Commit: 21d4968

- The Layout picker gains six asymmetric presets: big left with two or three
  small charts, two small charts left of a big chart, and big top or bottom
  with two small charts. The large cell is half the workspace and always stays
  in the main slot, so a single-chart workspace keeps its chart.
- The six presets render as icon tiles under the grid instead of Vela's text
  rows; the 4×4 grid and the SYNC switches are unchanged.

## 0.5.1 - 2026-12-13
Commit: 20b8227

- Every venue REST transport now runs on the siebly SDKs (`binance`,
  `okx-api`, `bybit-api`, `bitget-api`, `coinbase-api`,
  `@siebly/hyperliquid-api`), with a 20 s timeout, venue error mapping and the
  existing rate limiter. Binance reads `x-mbx-used-weight-1m` from the SDK's
  rate-limit state; Hyperliquid keeps its own weight accounting and fetches
  candles with one info request.
- Kline streams are adapter-owned: each venue adapter returns its own
  `BarsStream`, the shared runtime lives in `core/src/streams`, and Coinbase
  uses the polling stream.
- The headless market core is now the in-repo `core/` module
  (`@screener/core`, linked with `file:core`): browser-safe types and helpers,
  Node-only adapters, streams, hub and screener service. The app keeps the UI,
  Electron shell and transport through re-export shims.
- The desktop shell runs up to ten windows over one shared tab list. A tab's
  context menu opens it in a new window or moves it to one, the screener row
  menu opens a symbol in a new window, and the Window menu moves and focuses
  the active workspace. Each window keeps its own active tab, title and bounds;
  a move opens the copy and closes the source only after the new window paints.
  Alerts stay shared, with sound and system notifications on the main window.
- A typed renderer event bus carries `screener.snapshot`, `screener.patch` and
  the parsed `alerts.*` frames; batched market data stays in its own frames.
- The sidecar composition root is unchanged for users. No trading, auth or
  backend code is included.

## 0.4.6 - 2026-12-06
Commit: 65b993e

- Settings → Updates: release notes, automatic update checks every 10 minutes,
  install on quit, and a Check now that stays available and reports the result
  in a toast. What's New opens the bundled changelog for the versions since the
  last one seen; a first run only records the current version. The preferences
  live in the app profile and apply immediately.
- New alerts start with Telegram enabled when the sidecar reports it
  configured; editing a rule keeps its own channels.
- Telegram messages for an "Any alert" chart rule show the indicator and
  `alert()` instead of the internal Pine call-site id. Readable
  `alertcondition` titles and price alerts keep their header.
- Added `CONTRIBUTING.md`, a Russian `README.ru.md`, and new screenshots.

## 0.4.5 - 2026-12-06
Commit: ca55396

- Chart alerts can be edited from the Alerts panel. The pencil opens the same
  dialog for the name, watched condition, frequency and notification channels;
  the stored script, inputs, symbol and timeframe stay frozen. Each rule card
  carries an `Active` / `Paused` pill that pauses or resumes it.
- The title bar carries the app settings button after the theme toggle.
- Vela's Layout picker has a `Range` switch in its SYNC column: one visible time
  range across every chart, and each pan or zoom on the active chart follows on
  the others. Every chart keeps its own right margin in bars, the setting is
  saved with the workspace and named layouts, and a reload restores it.

## 0.4.4 - 2026-12-06
Commit: afd6c68

- Telegram alert delivery. Settings → Alerts stores the bot token and chat id
  in the sidecar (or reads `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID`), with a
  test message; a rule can send to Telegram beside its toast, sound and system
  notification. Messages are HTML and queued (~1 s apart, one retry on 429), and
  the token never reaches the renderer.
- Price alerts draw a draggable level line on every chart of their symbol, with
  a pill showing the live price and condition. Drag the pill to move the level,
  click it to edit, and its X deletes the rule; the full-width line is inert so
  chart hover and pan stay untouched. The Alerts panel pencil edits the same
  rule. Lines survive reloads and layouts and are recreated from the rules.
- Vela 0.11.1 (vela-ui 0.4.7): the All Hours session, a clearer market status
  badge and session dropdown, heatmap ellipses, and drawing and renderer fixes.
- `Restart and update` installs the update silently and relaunches the app.

## 0.4.3 — 2026-12-04
Commit: c716042

- Hidden workspace tabs stop re-running their Pine indicators on every live
  tick. Their charts and sidecar feeds stay live; returning to a tab recomputes
  each script once over the bars that arrived, and idle Pine workers exit on
  background tabs. The first run (adding or applying a script, restoring a
  layout, the AI probes) is never paused, and armed alerts in the sidecar keep
  firing. Strategy metrics and chart `alert()` output on a hidden tab stay at
  the last completed run until the tab is opened.
- The Help menu carries `Report a bug` and `Changelog`, which open the
  project's GitHub pages. The desktop build ships the external-link allow-list,
  so the renderer can only hand allow-listed URLs to the system browser.
- Vela 0.10.20 (vela-ui 0.4.5): horizontal line and ray label positions, a
  server-time-aware clock, and drawing, renderer and history-load fixes.

## 0.4.2 — 2026-11-27
Commit: 0398c41

- Binance USDⓈ-M klines subscribe on `/market/stream`. The legacy `/stream`
  path still opens but no longer delivers market streams after the April 2026
  split, so perp charts and screener rows get live bars from the socket again
  instead of the REST fallback.

## 0.4.1 — 2026-11-27
Commit: b417de0

- The screener keeps its candle series whole after the app is reloaded or the
  machine resumes. The sidecar re-subscribes a watched instrument's stream, and
  a stale tail or a hole in its series triggers one full-window refresh, so the
  RSI and volume windows no longer straddle a gap. While a series is gapped, the
  affected metrics show `-` instead of a wrong value.

## 0.4.0 — 2026-11-26
Commit: d45b5d2

- Binance spot is its own venue: `Binance Spot` lists USDT spot with its own
  rate budget, name and `BINANCE.SPOT:` chart symbols; the screener starts with
  it unchecked.
- Watch thresholds are per venue. Settings keeps one value per exchange, and
  removing a venue from the screener no longer changes another's threshold.
- Stored state migrates through database-style schema revisions
  (`screener.schemaVersion`) before React reads it. The upgrade moves legacy
  spot tabs, layouts, workspaces, favorites, order-flow preferences, watch
  thresholds and alert rules and history to `binance_spot` / `BINANCE.SPOT`.
- Binance USDⓈ-M instruments include its TradFi (equity and commodity)
  perpetuals such as `QQQUSDT`, beside the crypto contracts.
- Vela 0.10.19 (vela-ui 0.4.5): price tags on the scale, a compare overlay and
  drawing fixes.

## 0.3.0 — 2026-11-23
Commit: 64da42b

- The chart's right-click menu carries three app rows: `Copy price <price>`,
  `Add alert at <price>` and `Draw horizontal line at <price>`, taken from the
  crosshair under the click. Copying confirms with a toast; the line lands
  through the same undo-able drawing path as every other app drawing.
- Price alerts: `Add alert at <price>` opens a prefilled dialog with the level,
  condition (`Crossing`, `Crossing Up`, `Crossing Down`), frequency (`Only once`,
  `Every time`) and optional message. The sidecar keeps one live 1-minute
  subscription per symbol for all of its price alerts and evaluates the forming
  bar's `high`, `low` and previous close, so a sweep that crosses and returns
  still fires. Rules live in the same store and Alerts panel as chart alerts and
  keep running after the chart closes; an only-once rule is retired after its
  first hit.
- Each workspace tab keeps its own favorites list in the screener: the stars,
  the `Favorites` scope and import follow the tab's selected list, while the
  named lists, the export and the venue filter stay global. A new tab inherits
  the active tab's list, and deleting a list falls back to the global pick.
- The screener never shows rows of a venue this window unchecked. Snapshot and
  patch rows are filtered against the live venue selection, so a second app
  window widening the shared sidecar config, or a snapshot that races the venue
  prune, cannot leak foreign rows into the favorites list.
- An alert toast has an `Open chart` action, its system notification is
  clickable, and every row in the Alerts history has the same link. They open
  the tab that already shows the alert's symbol, or a new tab at the chart
  timeframe the alert was created with.
- A closed or replaced Order flow panel no longer keeps its live feeds. The
  panel still mounts with the workspace, but its socket opens only while the
  panel is visible and closes as soon as it is hidden.
- The Trades tape keeps the newest 2,000 raw fills (it still renders 500), so a
  long session does not grow without bound.

## 0.2.0 — 2026-11-22
Commit: 7d6d9c6

- Binance spot is listed beside its USDⓈ-M perpetuals. Spot rows, charts, the
  scanner, and order flow use the spot REST/WS endpoints; `BINANCE:BTCUSDT` is
  spot and `BINANCE:BTCUSDT.P` the perpetual, while a bare ticker still means the
  perpetual.
- The Order flow side panel aggregates public books and tapes from all six
  venues, with Binance spot and its perpetual as two separate books: a
  `BTCUSDT.P` chart reads seven books. `Book` shows the ladder around the chart
  venue's mid, `DOM` shows sold, bought and delta at each price since opening or
  Reset, and `Trades` filters by notional, joins one order's fills, pauses, and
  freezes on hover. The `Book` histogram follows the `Size` / `Total` choice, so
  `Running total` draws the cumulative ladder. Binance trades are marked `S` or
  `P`, and tiny sizes print as decimals instead of scientific notation. Prices
  group at a chosen step; each instrument keeps its own step and Book/DOM/Trades
  settings, while the visible tab and venue list stay panel-wide. The panel
  follows the active chart symbol. Changing the Exchange include list keeps the
  panel live: the wire accepts the stored venue and market ids, so unchecking
  Binance spot drops only that book instead of every feed.
- Pine indicators can arm an alert from their legend bell. The alert keeps a
  snapshot of the script, inputs, symbol and timeframe and runs on closed bars in
  the sidecar after the chart or workspace tab closes. The Alerts panel separates
  the armed rules from a persistent history, with toast, sound and system
  notifications, global unread badges, pause and delete. Only alerts you create
  reach the history: a chart's live alert events no longer add rows on their own.
  `request.*` scripts run through a sidecar session host over the venue hubs; a
  missing series adds a warning instead of stopping the rule, while a venue the
  app does not serve yields `na` without a warning, like the chart. The renderer
  ignores warning, error and live-event frames for a rule it no longer has, and
  its next config clears that stale rule from disk. Viewport-dependent scripts
  are rejected when the alert is created. Screener-wide alerts are not available.
- The alert runner now belongs to the sidecar process, not to the renderer
  socket: armed rules keep evaluating through app reloads and sidecar restarts,
  and events that fire while the app is away arrive as one summary toast on
  reconnect. Rules stay renderer-owned (`alerts.json` beside `ai.json` is the
  restart cache), cleared history stays cleared across reconnects, an only-once
  rule is retired on disk and cannot be resurrected by a stale reconnect, a
  paused rule re-enabled never fires the bar that closed while it was off, and a
  bar closed during a reconnect is no longer lost. `Screener.exe --smoke` runs
  against a throwaway alerts file and fails fast (with a written result instead
  of a modal dialog) when a sidecar already listens on 8787.

## 0.1.7 — 2026-11-21

- Updated Vela to 0.10.14.
- A Pine indicator keeps its fills, `bgcolor` spans, `hline`s and `barcolor`s when
  it runs again over older history. Previously those stayed on the first run's
  candles while the lines moved.
- The status bar countdown and clock correct for a slow device clock, so the
  countdown no longer jumps up a minute at the bar close.
- Maximizing one chart on a phone no longer keeps the hidden charts at full
  canvas size, which could exhaust Safari's memory on a 2×2 layout.

## 0.1.6 — 2026-11-19
Commit: 8e03e56

- Coin icons no longer come from a ticker-keyed logo CDN. Its logo id is not the
  ticker, so HYPE, ARB, SPX and PENGU showed another asset's mark. The sidecar
  now tries Ledger (the set Vela's bundled providers use), OKX, Binance, CoinCap
  and FMP, and the icon URL carries a version so browsers drop the cached image.
- Unchecking a venue now stops all of its work: a ticker poll already in flight
  cannot bring its rows back, its warm/refresh queues are dropped, and OKX's
  funding WebSocket closes (it reconnects when the venue is checked again).
- Workspaces, named layouts and chart settings templates now save only the chart
  settings that differ from Vela's default for the current theme. Theme colors
  and default values no longer enter the saved document, so a saved chart opens
  in the theme you are using, and changing one checkbox stores one checkbox.
  `Apply defaults` resets to the current theme's defaults, and the chart settings
  dialog follows the app theme.

## 0.1.5 — 2026-11-18
Commit: fd61db9

- Replay bar matches the reference: `Start bar` re-arms the chart picker,
  `Select date` is the alternate start, speed is a multiplier, the panel is
  draggable, and the X stops and exits.
- Picking dims every cell and can start from the clicked cell. History extension
  and the renderer's scroll-to-latest button are disabled while replaying.
- `Select date` opens a calendar immediately and works with no loaded bars. A
  date older than the loaded history deepens every cell with the reference
  cell's symbol before the replay starts.

## 0.1.4 — 2026-11-18
Commit: eb0d43e

- Bar replay: the `Replay` button after `Indicators` opens a control bar. Pick a
  bar or type a date, then play/pause, step, change speed, or stop. Every cell
  rewinds on one clock; Vela pauses live updates and mutes alerts. Session-only.

## 0.1.3 — 2026-11-18
Commit: 3170f99

- A title bar button appears when an update has downloaded. The app no longer
  opens a modal on its own; clicking the button asks before restarting.
- Update state is exposed to the renderer through the preload bridge, and the
  button reads the current state when the window opens.

## 0.1.2 — 2026-11-18
Commit: 6267dcb

- About shows the package version (`Version 0.1.2`) next to the build stamp
  (`Build 0.2026...`).
- Verified a differential update from 0.1.1.

## 0.1.1 — 2026-11-18
Commit: bf550c9

- Patch release used to verify the GitHub release update path.

## 0.1.0 — 2026-11-18
Commit: 308c490

- First public NSIS installer for Windows.
- GitHub release updater with `latest.yml` and background downloads.
- HashHedge partner button in the title bar.
- MIT license and the workspace screenshot in the README.

[0.1.4]: https://github.com/alexrichi/screener-v2/releases/tag/v0.1.4
[0.1.3]: https://github.com/alexrichi/screener-v2/releases/tag/v0.1.3
[0.1.2]: https://github.com/alexrichi/screener-v2/releases/tag/v0.1.2
[0.1.1]: https://github.com/alexrichi/screener-v2/releases/tag/v0.1.1
[0.1.0]: https://github.com/alexrichi/screener-v2/releases/tag/v0.1.0
