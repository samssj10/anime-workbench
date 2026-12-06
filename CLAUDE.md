# Anime Character Asset Workbench

Browser tool that turns one anime character image into a rigged, animated, game-ready asset:
a live puppet (blink, breath, look-at), AI-generated expressions/outfits that slot into the rig,
a consistency review, game-scene previews, and an export with a standalone runtime player.

This is a portfolio project for a frontend role on an anime-games team. Reviewers will read the
code. Optimise for: correctness, smooth 60 fps rendering, clean architecture, and polish.

- Product + technical spec: `docs/SPEC.md` (source of truth for behaviour)
- Phased build plan with acceptance criteria: `docs/BUILD_PLAN.md`
- Current status: `docs/PROGRESS.md` (update at the end of every work session)
- Architecture decisions: `docs/DECISIONS.md` (append an entry for any non-trivial choice)

## Commands

```bash
pnpm install
pnpm dev                 # web app (apps/web) at http://localhost:5173
pnpm dev:gateway         # Cloudflare Worker locally (apps/gateway) via wrangler
pnpm typecheck           # tsc --noEmit across all packages
pnpm lint                # eslint (flat config) + prettier --check
pnpm test                # vitest, all packages
pnpm test:e2e            # playwright (apps/web/e2e)
pnpm build               # production build of every package
pnpm verify              # typecheck + lint + test + build — must pass before any task is "done"
```

Run a single test file: `pnpm vitest run path/to/file.test.ts`.
Update Playwright screenshots only when a visual change is intended: `pnpm test:e2e --update-snapshots`.

## Repository layout

```text
apps/
  web/                    Vite + React 19 + TypeScript app
    src/
      app/                React shell: modes, panels, tools, command palette, keymap
      doc/                Project types, store, commit(), undo/redo, persistence (IndexedDB)
      render/             WebGL2 renderer, camera, shaders, draw pipeline, idle animation driver
      workers/            Comlink workers: mesh, image ops (crop/composite/cut/fill), review checks
      gen/                Job runner, gateway client, ModelProvider interface, prompt building
      scenes/             Visual-novel and gacha preview stages
      export/             Atlas packing, rig.json writer, zip
      lib/                Small shared utilities (math, ids, hashing, clock, rng)
    e2e/                  Playwright specs + screenshot baselines
  gateway/                Cloudflare Worker: provider proxy, rate limit, demo cache
packages/
  rig-core/               Pure TS, no DOM: rig types, keyform interpolation, deformation, hierarchy
  player/                 Standalone WebGL2 runtime that loads rig.json + atlas (depends on rig-core only)
fixtures/                 Placeholder character + sample projects used by tests and demo mode
docs/                     SPEC, BUILD_PLAN, PROGRESS, DECISIONS
```

`packages/rig-core` is shared by the editor renderer and the exported player so the two can never
drift. Anything that computes vertex positions lives there.

## Architecture rules (do not break these)

1. **One write path.** Every document mutation goes through `commit(label, recipe)` in `apps/web/src/doc`,
   built on Immer `produceWithPatches`. No component, worker or renderer mutates the document directly.
2. **Renderer is outside React.** The WebGL renderer owns its canvas and its own `requestAnimationFrame`
   loop. It reads the store via `subscribe`/selectors. React must never re-render per frame.
   No React state for anything that changes every frame (camera during drag, animation time, parameters during idle).
3. **Continuous gestures commit once.** Drags, slider scrubs and brush strokes update transient state
   (outside the document) while moving and commit a single labelled change on pointer up.
4. **Heavy work runs in workers.** Meshing, image decode/encode, crop/composite/cut, push-pull fill, hashing
   and review checks run in workers via Comlink. The main thread does not loop over pixels.
5. **Images are immutable blobs keyed by SHA-256.** The document stores `BlobRef`s, never pixel data.
   Undo swaps references; it never copies images.
6. **Derived data is not history.** Meshes and GPU resources are caches derived from the document,
   excluded from undo patches and rebuilt on change.
7. **Model calls are background jobs.** Generation never blocks the UI. Jobs can be cancelled, can fail
   with a visible reason, and can be retried. All provider access goes through the `ModelProvider` interface.
8. **Determinism for tests.** Time and randomness are injected (`Clock`, seeded `Rng` in `src/lib`).
   No direct `Date.now()`, `performance.now()` or `Math.random()` in rig/animation code.

## Code conventions

- TypeScript `strict` plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. No `any`;
  use `unknown` and narrow. No non-null `!` assertions except in tests.
- Named exports only. One React component per file, `PascalCase.tsx`; other modules `camelCase.ts`.
- Pure functions for math and data transforms; keep side effects at the edges.
- Discriminated unions with exhaustive `switch` (assert `never` in default) for deformers, jobs, tools, modes.
- Validate untrusted input (imported files, rig.json, provider responses) with zod at the boundary.
- Errors: no silent catches. Surface user-facing failures via the toast/notice system with a clear message.
- Comments explain *why*, not *what*. Every exported function in `rig-core` gets a short TSDoc.
- Styling: CSS Modules plus CSS custom properties (design tokens in `app/theme/tokens.css`). Dark theme first, light theme supported.
- UI primitives: Radix UI. Command palette: cmdk. Do not add other component libraries.

## Dependencies

Approved: react, react-dom, zustand, immer, @radix-ui/*, cmdk, comlink, idb, zod, nanoid, twgl.js,
simplify-js, cdt2d, jszip, maxrects-packer, vitest, @playwright/test, @axe-core/playwright, wrangler.

**Ask before adding any other dependency.** Never add Pixi, Three.js, Konva, Fabric or any other rendering
or canvas framework — the hand-written WebGL2 renderer is the point of the project.

## Testing requirements

- `packages/rig-core`: unit tests for every function (interpolation, warp, rotate, hierarchy). Include
  property-style tests (e.g. zero parameters → rest pose; rotate by θ then −θ → identity within 1e-5).
- `apps/web/src/doc`: tests for commit/undo/redo round-trips and persistence round-trips.
- Workers: test the pure functions they wrap, not Comlink plumbing.
- E2E (Playwright, Chromium with `--use-angle=swiftshader` for WebGL): one spec per user-journey step in
  SPEC §User journey, plus screenshot tests of the canvas at fixed clock time with a pixel tolerance.
- Accessibility: `@axe-core/playwright` scan on every mode; zero serious/critical violations.
- A bug fix starts with a failing test that reproduces it.

## Performance budgets (verify, don't assume)

| Metric | Budget |
| --- | --- |
| Frame time, idle puppet, 1080p canvas | ≤ 8 ms |
| Worst frame over 5 min idle | ≤ 16 ms |
| Mesh rebuild after outline edit | ≤ 50 ms |
| Project load with 20 MB textures | ≤ 1 s |

The dev HUD (backtick key) shows frame time avg/p99/max. Report measured numbers in PROGRESS.md
whenever rendering code changes.

## Accessibility (non-negotiable)

Keyboard access to every action (also via command palette). Layer tree is an ARIA `tree`. Sliders are native
range inputs with `aria-valuetext`. Arrow-key nudging for points and pivots. Visible focus. WCAG AA contrast.
`prefers-reduced-motion` disables idle animation, wobble previews and particles.

## How to work in this repo

1. Work one phase of `docs/BUILD_PLAN.md` at a time, in order. Do not start a later phase early.
2. Before writing code for a phase: read the phase and the SPEC sections it references, then post a short
   plan (files to create/change, key types, test plan, open questions) and wait for approval.
3. Implement in small, reviewable steps. Commit after each coherent step using Conventional Commits
   (`feat(render): add warp deformer`, `test(rig-core): …`, `fix(doc): …`). Work on a branch `phase-NN-<slug>`.
4. Run `pnpm verify` before saying a step is done. If it fails, fix it — never skip, disable or weaken a test
   or lint rule to get green. If a rule seems wrong, say so and ask.
5. Check every acceptance criterion of the phase explicitly. For UI work, run the app and verify in the
   browser with Playwright (screenshots), not just by reading code.
6. At the end of a phase: run the `reviewer` subagent on the diff, address its findings, update
   `docs/PROGRESS.md` (done, measured numbers, known issues, next step), and stop for review.
7. If the spec is ambiguous or seems wrong, stop and ask instead of guessing. Record resolved decisions in
   `docs/DECISIONS.md`.

## Things not to do

- No backend, accounts, auth, analytics or cloud sync. Persistence is IndexedDB; the only server is the gateway.
- No automatic part segmentation, no custom painting brush engine, no model training.
- No secrets in the repo or in client code. Provider keys live only in Worker secrets (`wrangler secret put`).
- No copyrighted characters or fan art in fixtures or demo assets.
- Don't refactor outside the current phase's scope without asking.
