# Progress

Update at the end of every session. Newest entry first. Keep each entry short and factual.

## Current status

- **Phase:** 0 — Scaffold and tooling (implemented, awaiting review)
- **Branch:** phase-00-scaffold
- **Gate A:** not reached · **Gate B:** not reached

## Measurements

| Date | Metric | Value | Machine / browser | Notes |
| ---- | ------ | ----- | ----------------- | ----- |
|      |        |       |                   |       |

## Log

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
