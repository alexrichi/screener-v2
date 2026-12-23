# Contributing to Screener v2

Screener v2 is a desktop crypto screener built on Vela charts and a Pine
Script engine. The app code is MIT licensed. Read `README.md` for what it does,
`DEVELOPMENT.md` for local modes and releases, and `AGENTS.md` for the
architecture and the verification rules. This guide is the short version.

## Code of conduct

Be direct about the code, be decent to the people. Review comments explain the
problem, not the person.

## Before you start

- Node 24 and npm.
- The app resolves three local sibling checkouts; they must exist:

  ```
  ../Vela
  ../pine-engine
  ../pine-editor
  ```

  They are read-only from this repository — change them in their own repos.
- No `.env` is needed. Model keys and bot tokens live in the sidecar settings
  under the platform config directory (`%APPDATA%` on Windows), never in the
  repository.

## Making a change

- One change, one purpose; keep a refactor and a behaviour change apart.
- Branch off `dev-oak` (`fix/…`, `feat/…`, `docs/…`) and open the change against
  `dev-oak`. `main` is the release branch.
- Reproduce first; a bug fix starts with a failing test when the bug is logical.
- Make the smallest correct change at the right seam, reusing existing helpers,
  primitives and state.
- Present the change and wait for approval before committing. Do not push
  branches, tags or releases without an explicit request.

## The gate

Always run:

```
npm run typecheck
npm test
npm run build
```

There is no lint script; do not claim one. Then prove the change where it runs:

| Change | Run | Proof |
|---|---|---|
| Pure logic | `npm test` | A targeted test that fails without the change |
| UI, chart, Vela, scanner, persistence, layout | `npm run dev` | The real interaction in a browser |
| Worker or bundle | `npm run build`, `npm run preview` | The worker runs, the console is clean |
| Desktop shell, IPC, updater | `npm run electron:pack` | `Screener.exe --smoke` exits 0 with rows |
| A sibling package changed | Its `typecheck` and `test` | The package is green before the app gate |

## Verify for real

- A green suite proves nothing about a new feature; prove it through the same
  surface the user uses.
- Probe the computed reality — row counts, canvas size, dynamic columns, the
  resolved colour, the persisted value — not element presence.
- Say what you ran and what you did not run; mark anything unverified.

## Code style

- TypeScript strict; avoid `any` and validate untrusted data at the boundary.
- Use `src/ui/` and semantic theme tokens, not raw hex.
- Data access lives in `src/lib/`, `src/venues/` and the sidecar; components
  never call an exchange.
- Use Vela's public seams; do not fork or patch Vela from this repository.
- No new dependency without a concrete need.
- English in code, comments, docs and commit messages. Do not name competing
  chart products. Comments state constraints, not the next line.

## State and persistence

- App keys use the `screener.*` namespace and are validated on read; each
  workspace document lives at `screener-v2:ws:<tabId>`.
- A storage shape change gets a file in `src/lib/migrations/` and the next
  `screener.schemaVersion`; runtime code reads the current schema only.
- Never commit keys, tokens, `.env` files or local caches.

## Commits and releases

- Messages are clear, imperative English and explain the why.
- Every release records its version, date, commit and bullets in `CHANGELOG.md`;
  the checklist is in `DEVELOPMENT.md`.
- Tags and published releases happen only on an explicit request.

## Licensing

- First-party code — the app, `@screener/core`, `pine-engine` and
  `pine-editor` — is MIT-licensed under its own `LICENSE` files. Those licences
  are not repeated in `THIRD_PARTY_NOTICES.md`.
- Third-party notices live in `THIRD_PARTY_NOTICES.md`: Vela (Apache-2.0, with
  its `NOTICE` reproduced verbatim) and the MIT-licensed components grouped
  under a single MIT permission text. When adding, updating or adapting
  third-party code, update that file once, without duplicating entries or
  licence texts.
- Keep Vela's attribution mark enabled; see the attribution requirement in
  its `NOTICE` in `THIRD_PARTY_NOTICES.md`.
- LuxAlgo Library sources keep their own header (usually CC BY-NC-SA 4.0);
  private use is fine, redistribution needs those terms.
- Do not relicense third-party code.

## Getting help

Start with `AGENTS.md` and the Vela docs at
<https://docs.luxalgo.com/vela>. Otherwise open an issue with the build stamp
and the steps that lead to the problem.
