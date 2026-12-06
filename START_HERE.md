# Start here

How to build the Workbench with Claude Code using this kit.

## 1. Set up the repo

```bash
mkdir anime-workbench && cd anime-workbench
git init -b main
# copy everything from this kit into the repo root (CLAUDE.md, docs/, .claude/)
git add . && git commit -m "chore: add project spec and Claude Code instructions"
```

Prerequisites: Node 22 LTS, pnpm (`corepack enable`), a GitHub repo, and a Cloudflare account (Pages + Workers).
You only need a model-provider API key from Phase 8 onwards; everything before that runs on the mock provider.

## 2. Kick off

Start Claude Code in the repo root and paste:

> Read CLAUDE.md, docs/SPEC.md and docs/BUILD_PLAN.md fully. Then tell me, in under 15 bullet points:
> anything in the spec that is ambiguous, contradictory or risky; any dependency or tooling choice you'd push back on
> and why. Don't write code yet.

Resolve what it raises (record answers in `docs/DECISIONS.md`), then:

> /phase 0

## 3. The loop for every phase

1. `/phase N` → Claude Code posts a plan → you approve or adjust it.
2. It implements in small commits, running `pnpm verify` after each step.
3. It runs `/verify` and the `reviewer` subagent, fixes findings, updates PROGRESS.md and stops.
4. You review: run the app yourself, read the diff, check the acceptance list. Merge the branch.
5. `/clear` (fresh context), then `/phase N+1`.

At **Gate A** (after Phase 6) and **Gate B** (after Phase 11), look at the result in the browser yourself before continuing.

## 4. Tips

- Use plan mode (Shift+Tab) for Phases 1, 2, 5 and 7 — they set architecture everything else depends on.
- Keep each session to one phase. If a phase runs long, ask for a PROGRESS.md update, `/clear`, and resume with `/phase N`.
- When something looks off on screen, give it a screenshot. It fixes visual issues much faster from images.
- Read the diffs for `packages/rig-core` and `apps/web/src/render` closely. That is the code interviewers will ask about, so you need to own it.

## 5. Things only you can do

- Final sample character art you own or commissioned (no fan art of existing IP).
- Choosing the model provider and adding its key: `wrangler secret put PROVIDER_API_KEY` in `apps/gateway`.
- Judging whether the puppet *feels* good, and tuning the motion.
- Recording the demo video, sharing with real users, and writing the application.
