---
description: Run every quality gate and check the current phase's acceptance criteria
---

1. Run `pnpm verify`. If anything fails, fix the cause (never disable, skip or weaken a test or lint rule) and re-run until green.
2. Run `pnpm test:e2e`. For any screenshot diff, open the diff image and decide whether the change was intended; only update snapshots for intended visual changes, and say which ones you updated.
3. Start the app, walk through the features touched in this phase in a real browser via Playwright, and capture screenshots of each mode affected.
4. If rendering or animation code changed, read the dev HUD numbers (avg / p99 / max frame time) during a 60-second idle run and compare with the budgets in `CLAUDE.md`.
5. List each acceptance criterion of the current phase from `docs/BUILD_PLAN.md` with ✅ or ❌ and the evidence (test name, screenshot, measurement).
6. Report any console errors or warnings seen during the run.
