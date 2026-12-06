---
description: Start or resume a build phase from docs/BUILD_PLAN.md
argument-hint: <phase number>
---

Work on Phase $ARGUMENTS of `docs/BUILD_PLAN.md`.

1. Read `CLAUDE.md`, `docs/PROGRESS.md`, Phase $ARGUMENTS in `docs/BUILD_PLAN.md`, and every `docs/SPEC.md` section it references.
2. Confirm all earlier phases are marked done in PROGRESS.md and any gate before this phase has passed. If not, stop and tell me.
3. If this phase has no work yet: create branch `phase-<NN>-<slug>` and post a plan:
   - files to create or change, grouped by package
   - key types and function signatures
   - test plan mapped to each acceptance criterion
   - risks and open questions about the spec
   Then **wait for my approval** before writing code.
4. If work already exists: summarise what is done vs. remaining against the acceptance criteria, then continue.
5. Implement in small steps. After each step run `pnpm verify`, then commit with a Conventional Commit message.
6. When all tasks are done, run `/verify`, then use the `reviewer` subagent on `git diff main...HEAD`. Fix its findings or explain why not.
7. Update `docs/PROGRESS.md` (and `docs/DECISIONS.md` for any non-trivial choice), then stop and report:
   acceptance criteria with ✅/❌ and evidence, measured numbers, known issues, and what Phase <next> needs from me.
