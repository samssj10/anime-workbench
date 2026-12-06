# Progress

Update at the end of every session. Newest entry first. Keep each entry short and factual.

## Current status

- **Phase:** 1 — Document model and store (implemented, awaiting review)
- **Branch:** phase-01-doc-model
- **Gate A:** not reached · **Gate B:** not reached

## Measurements

| Date | Metric | Value | Machine / browser | Notes |
| ---- | ------ | ----- | ----------------- | ----- |
|      |        |       |                   |       |

## Log

### 2026-12-06 — Phase 1: document model and store

- Done: rig-core types (`Id`, `Vec2`, `Deformer`, `Parameter`, `Mesh`); doc types and zod schema with referential
  checks; pure history engine and vanilla Zustand store with `commit`/`undo`/`redo`/`jumpTo`; IndexedDB layer
  (projects, history, jobs, blobs); blob store with history-aware GC; debounced autosave; `lib` clock, rng, hash, ids.
  Decision 009. Added runtime deps zustand, immer, idb, zod, nanoid (approved) and dev dep fake-indexeddb.
- Acceptance criteria checked:
  - commit -> undo -> redo deep-equal for 20 seeded random recipes (3 seeds): OK (`commit.test.ts`).
  - persistence round-trip of document, history and jobs, and restored history still undoes/redoes: OK (`persistence.test.ts`).
  - jobs and derived data excluded from history: OK (jobs live in their own store slice; no `jobs` key in the document or schema).
- Measured: none (no rendering code).
- Review: reviewer subagent found 2 blockers (GC could delete blobs undo still needs; GC ignored unsaved live state)
  and 7 should-fix items; all fixed with regression tests (53 tests total). Items left open: single-tab GC assumption,
  main-thread hashing, ESLint restriction on `setState` (all in decision 009).
- Known issues: single-tab assumption for blob GC; `pagehide` flush is best effort. No `rig-core` function tests yet
  because Phase 1 adds types only.
- Next: Phase 2 (app shell, keymap, canvas and renderer foundation). Post a plan first. Carry-overs from Phase 1:
  wire autosave `onError` and the store's `onError` to the toast system; add an "unsaved changes" indicator; add an
  ESLint restriction on `setState` outside `doc/`; call `autosave.flush()` on `pagehide`/`visibilitychange`.

### 2026-12-06 — Phase 0: scaffold

- Done: pnpm workspace (web, gateway, rig-core, player, fixtures); strict TS base config; ESLint 9 flat config with
  CLAUDE.md rules encoded; Prettier; Vitest 5 projects; Playwright (Chromium, SwiftShader) with smoke, axe and WebGL2
  specs; blank React shell with design tokens (dark and light); gateway Worker with /health; Workers static-assets
  config; original placeholder chibi (SVG and 1024x1024 PNG); GitHub Actions CI; decisions 004-007.
- Acceptance criteria checked:
  - pnpm verify and pnpm test:e2e pass on a clean clone (fresh clone, frozen-lockfile install): OK, 8 unit tests, 4 e2e tests (pnpm verify does not run e2e; CI runs both).
  - CI passes on a PR: NOT VERIFIED. No remote yet (decision 004). Workflow syntax checked with Prettier only.
  - Blank shell with one smoke e2e test: OK.
- Measured: none (no rendering code yet).
- Review: reviewer subagent found no blockers; fixes applied (decision 008). Open: jsdom/globals/@eslint/js need user approval.
- Known issues: CI unverified (criterion stays open until a remote exists; first PR is the gate); pnpm/action-setup behaviour with pnpm 12 untested; Workers Builds free-plan limits unconfirmed.
- Next: Phase 1 (document model and store). Use plan mode.

<!-- Template:
### YYYY-MM-DD — Phase N: <slug>
- Done:
- Acceptance criteria checked:
- Measured:
- Known issues:
- Next:
-->
