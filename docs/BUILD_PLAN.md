# Build plan

Fourteen phases in strict order. Each phase ends with `pnpm verify` green, every acceptance criterion checked,
a reviewer-subagent pass, and an updated `docs/PROGRESS.md`. Then stop for human review.

Two hard gates:
- **Gate A (after Phase 6):** the puppet idles at 60 fps for 5 minutes with no holes at full head turn. No AI work before this passes.
- **Gate B (after Phase 11):** feature freeze. The full journey works end to end on every sample. After this, only polish, fixes and showcase.

Rough calendar (part-time): Phases 0–3 week 1 · 4–6 week 2 · 7–8 week 3 · 9–11 week 4 · 12–13 week 5.

---

## Phase 0 — Scaffold and tooling

**Goal:** an empty but production-grade monorepo where every command in CLAUDE.md works.

Tasks
- pnpm workspace: `apps/web`, `apps/gateway`, `packages/rig-core`, `packages/player`, `fixtures/`.
- Shared `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), project references.
- ESLint flat config (typescript-eslint strict-type-checked, react-hooks, jsx-a11y), Prettier.
- Vitest workspace config; Playwright in `apps/web/e2e` with Chromium launched with `--use-angle=swiftshader`.
- Root scripts: `dev`, `dev:gateway`, `typecheck`, `lint`, `test`, `test:e2e`, `build`, `verify`.
- GitHub Actions CI: install (cached), `verify`, `test:e2e`, upload Playwright report on failure.
- Cloudflare Pages deploy config for `apps/web` (preview per PR); wrangler config for `apps/gateway`.
- Placeholder character: an original simple SVG chibi with separable parts, rasterised to `fixtures/placeholder.png` (1024 × 1024) by a script. This is for dev/tests only.
- Create `docs/PROGRESS.md` and `docs/DECISIONS.md` from their templates if missing.

Acceptance
- [ ] `pnpm verify` and `pnpm test:e2e` pass on a clean clone.
- [ ] CI passes on a PR.
- [ ] App shows a blank shell page; one smoke e2e test asserts it renders.

---

## Phase 1 — Document model and store

**Spec:** §5, §7 Undo/redo, §3.1.

Tasks
- Types from SPEC §5 in `apps/web/src/doc/types.ts`; rig-specific types (`Deformer`, `Parameter`, `Mesh`) live in `packages/rig-core` and are re-exported.
- Zustand store holding `Project` + transient UI state (kept separate).
- `commit(label, recipe)` using `produceWithPatches`; undo/redo stacks; history labels; jump-to-entry.
- `lib/clock.ts` (real + fake clock), `lib/rng.ts` (seeded, e.g. mulberry32), `lib/hash.ts` (SHA-256 via SubtleCrypto).
- Blob store: put/get by hash in IndexedDB; ref-counting/GC on project open.
- Persistence: debounced autosave of document + history; load; project list; delete.
- zod schema for `Project` used on load.

Acceptance
- [ ] Unit tests: commit → undo → redo returns deep-equal documents for 20 random recipes (seeded).
- [ ] Persistence round-trip test: save, reload, document and history identical.
- [ ] Jobs and derived data are excluded from history.

---

## Phase 2 — App shell, keymap, canvas and renderer foundation

**Spec:** §4, §6.3 (items 1, 5), §7 Layout, Keyboard shortcuts.

Tasks
- Layout: top bar with modes, left tool strip, canvas area, right panel, status line. Design tokens, dark + light themes.
- Keymap registry → command palette (cmdk) → shortcuts help dialog (`?`). Every action is a registered command.
- Start screen: project list, new project from image (worker downscale > 2048), sample picker.
- WebGL2 renderer class (no React inside): context setup, resize with devicePixelRatio, own rAF loop, camera
  (pan/zoom with cursor-anchored zoom, transient state only), textured-quad draw of the base image,
  context-loss handling.
- Dev HUD: frame time avg / p99 / max over a rolling window.

Acceptance
- [ ] Import an image → it renders sharply at any zoom; pan/zoom is smooth with no React re-renders during drag (verify with React Profiler or a render counter in dev).
- [ ] Every shortcut in SPEC §7 that applies so far is in the palette and the help dialog.
- [ ] axe scan of shell and start screen: zero serious/critical issues.
- [ ] E2E screenshot of the base image at fixed camera.

---

## Phase 3 — Rig editor

**Spec:** §3.2 (except hidden fill), §7 Microinteractions (outline, pivot).

Tasks
- Pen tool with preview path, curve drag (flattened on commit), Enter/Esc, alpha-edge snap (Alt disables).
- Select tool: move points, multi-select, delete point, arrow-key nudge.
- Part creation commits outline + texture cut (worker, outline dilated 2 px) as one undo step.
- Layer tree: ARIA tree, drag-to-reorder and reparent, visibility, rename (F2), keyboard operation.
- Pivot tool with live ±15° wobble preview (transient, not committed).
- Parts render as textured polygons (temporary: simple triangulation until Phase 4).
- Outline-closed microinteraction.

Acceptance
- [ ] Rig the placeholder into 8+ parts using only the keyboard for tree operations.
- [ ] Every edit is undoable with a meaningful label.
- [ ] E2E: draw a part, reparent it, rename it, undo all, document equals initial state.

---

## Phase 4 — Meshing

**Spec:** §6.1.

Tasks
- Mesh worker: simplify → interior grid → CDT → clip → UVs. Pure function in a module with tests; Comlink wrapper.
- Mesh cache keyed by part id + outline hash; rebuild on outline change; GPU buffers per part.
- Debug overlay: wireframe toggle (command palette).

Acceptance
- [ ] Unit tests: every vertex inside or on the outline; no degenerate triangles; triangle count stable for identical input.
- [ ] 12-part placeholder meshes in ≤ 50 ms (log measurement in PROGRESS.md).
- [ ] Rendering with meshes is pixel-identical (within tolerance) to Phase 3 at rest pose.

---

## Phase 5 — Deformation and parameters

**Spec:** §6.2, §3.5 (parameters), §2 step 3.

Tasks
- `rig-core`: key interpolation, warp (bilinear lattice), rotate, hierarchy traversal with rigid parent transforms,
  `evaluateRig(rig, params, out)` writing into preallocated buffers (no per-frame allocation).
- Default parameter set and a default rig template (head rotate on Head X, head warp on Head Y, eye warps on Eye open, mouth warp on Mouth open, body warp on Breath).
- Animate mode: parameter sliders (native range, `aria-valuetext`), keyform editing (pick a parameter value, drag lattice points, commit as a key).
- Renderer uploads deformed vertices each frame via `bufferSubData`.

Acceptance
- [ ] rig-core tests: params at default → rest pose exactly; rotate θ then −θ → identity within 1e-5; interpolation clamps at ends; child follows parent rotation.
- [ ] `evaluateRig` on 10,000 vertices < 1 ms (benchmark test with Vitest `bench`).
- [ ] Zero allocations in the per-frame path (verify with a heap snapshot comparison or allocation counter in dev).

---

## Phase 6 — Idle animation and hidden-area fill v1 → **Gate A**

**Spec:** §3.2 hidden fill v1, §3.5 idle, §6.3 item 2.

Tasks
- Idle driver: blink scheduler (seeded), breath sine, look-at with critically damped spring, all on the injected clock.
- Reduced-motion: idle off by default when `prefers-reduced-motion`.
- Push-pull fill in a worker; "Fill hidden areas" command; fills drawn behind their part.
- Overlap part outlines by 2 px where parent/child meet to avoid seams.

Acceptance (Gate A)
- [ ] Head X/Y at extremes on all samples: no holes or seams visible (screenshot tests at both extremes).
- [ ] 5-minute idle run: avg ≤ 8 ms, max ≤ 16 ms at 1080p (record numbers + machine in PROGRESS.md).
- [ ] E2E with fake clock: blink happens at the seeded times; screenshot at t = 1.0 s is stable across runs.
- [ ] **Stop. Human checks the puppet in the browser before Phase 7 starts.**

---

## Phase 7 — Generation infrastructure

**Spec:** §6.4.

Tasks
- `apps/gateway`: routes `POST /jobs`, `GET /jobs/:id`, `DELETE /jobs/:id`; request validation (zod); CORS; per-IP rate limit; demo cache lookup; `ModelProvider` interface with `MockProvider` and one real adapter (check the provider's current API docs; keep all provider details inside the adapter).
- Client job runner: queue (max 2 concurrent), states, cancel via AbortController + DELETE, 90 s timeout, retry, persistence of job records (not in undo history).
- Image ops worker: crop + context, resize, feathered composite, cut by outline.
- Dev uses MockProvider by default; real provider enabled by env var.

Acceptance
- [ ] Gateway unit tests for validation, rate limit and demo-cache hits (wrangler/miniflare test env).
- [ ] Client tests: cancel, fail, timeout and retry transitions; UI stays interactive while 2 jobs run (e2e asserts canvas still pans).
- [ ] No API key anywhere in `apps/web` build output (CI grep check).

---

## Phase 8 — Mask, generate and expressions; hidden fill v2

**Spec:** §3.3, §2 step 4, §6.3 item 3, §3.2 v2.

Tasks
- Mask brush (size/hardness/feather) as an overlay layer; auto-mask from selected parts; mask stored as a blob.
- Generate panel: presets, prompt, character card editor, strength slider, seed control; candidate tray with shimmer placeholders.
- Hover preview on the live puppet; accept (Enter / 1–4) → cut into part textures → `Expression` committed.
- Expression switcher in Animate mode with 120 ms crossfade; outfit flow with body mask.
- Hidden fill v2: "Fill with AI" option using a `fill` job; falls back to v1 on failure.

Acceptance
- [ ] With MockProvider: accepting a candidate adds an expression that plays on the rig with no manual alignment (e2e).
- [ ] Undoing an accept removes the expression and keeps the candidates.
- [ ] Manual check with the real provider on one sample; record outcome and prompt/strength settings in DECISIONS.md.

---

## Phase 9 — Consistency review

**Spec:** §3.4, §6.5.

Tasks
- Review grid, swipe, onion-skin, difference shader.
- Checks worker (palette ΔE2000, seam band gradient, contour IoU) storing `ReviewResult` on the expression.
- Badges with reason; "Fix" jumps to Generate with the area pre-masked and the previous seed.

Acceptance
- [ ] Unit tests with synthetic images: changed eye colour flags palette; hard-edged paste flags seam; shifted jaw flags contour; identical image flags nothing.
- [ ] E2E: a deliberately bad variant from a test fixture gets a badge without user input.

---

## Phase 10 — Game preview scenes

**Spec:** §3.6.

Tasks
- Stage switcher. Visual-novel scene: script parser (`[expr] text` lines, zod-validated), typewriter, nameplate, mouth flap tied to typing.
- Gacha reveal: card flip, rarity glow shader in the post pass, particles (reduced-motion aware), idle inside the card.

Acceptance
- [ ] Parser unit tests including malformed lines (clear error, no crash).
- [ ] A 5-line script plays end to end and switches expressions on cue (e2e with fake clock).

---

## Phase 11 — Export and player → **Gate B**

**Spec:** §3.7, §5 Export format.

Tasks
- Atlas packing, `rig.json` writer with zod schema from rig-core, expression renders, README template, zip download.
- `packages/player`: `createPlayer(canvas, rigJson, atlasImage)` with `setParameter`, `setExpression`, `startIdle`, `dispose`. Uses rig-core only. Small example page in `packages/player/example`.
- Copyable 10-line snippet in Export mode.

Acceptance (Gate B)
- [ ] Round-trip test: export → load in player example → screenshot matches the editor render within tolerance.
- [ ] Player bundle size reported in PROGRESS.md (target < 30 KB gzipped excluding the atlas).
- [ ] Full journey e2e (steps 1–7) passes on every sample.
- [ ] **Feature freeze. Stop for human review.**

---

## Phase 12 — Polish, accessibility and performance pass

Tasks
- Microinteraction pass against SPEC §7; consistent easing and durations from tokens.
- Full keyboard walkthrough of the journey; fix every gap. axe clean on all modes and stages.
- Perf: verify every budget in SPEC §8 and record numbers; fix regressions.
- Error states: empty states, provider down, storage quota exceeded, unsupported browser (no WebGL2).
- Light theme check.

Acceptance
- [ ] All budgets met and recorded.
- [ ] Journey completable keyboard-only (recorded as an e2e test).
- [ ] No console errors or warnings during the full-journey e2e.

---

## Phase 13 — Showcase

Tasks
- Demo mode: app opens on a sample that is already idling; demo cache covers every preset for every sample.
- README: one-line pitch, GIF/video placeholder, live link, features, architecture diagram, technical decisions
  (renderer outside React; patch-based undo with hashed blobs; cutting variants into rig parts; consistency checks
  and final thresholds), perf table with machine, how to run.
- `docs/WRITEUP.md`: longer technical write-up drafted from DECISIONS.md.
- Production deploy of app and gateway; set rate limits; verify no secrets in the bundle.

Acceptance
- [ ] Fresh visitor reaches an animated character in under 3 seconds on the live URL.
- [ ] README renders correctly on GitHub; all links work.

Human-only tasks (Claude Code cannot do these): final sample character art you own or commissioned,
recording the demo video, sharing with users and collecting feedback.
