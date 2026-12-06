# Decisions

Short architecture decision records. Append; never rewrite history — supersede with a new entry instead.
These feed the README's "technical decisions" section and `docs/WRITEUP.md`.

<!-- Template:
## NNN — <title> (YYYY-MM-DD)
- Context: what problem or ambiguity forced a choice
- Decision: what we chose
- Alternatives: what else was considered and why not
- Consequences: what this makes easier / harder
-->

## 001 — Renderer lives outside React (2026-12-06)

- Context: the canvas updates every frame during idle animation, drags and scrubs.
- Decision: a plain TypeScript WebGL2 renderer with its own rAF loop, reading the store via subscriptions. React renders panels only.
- Alternatives: react-three-fiber or a React-driven canvas — rejected: per-frame reconciliation cost and less control over GPU resources.
- Consequences: two worlds to keep in sync, solved by the single `commit()` write path.

## 002 — Shared rig-core package (2026-12-06)

- Context: the editor and the exported runtime must deform meshes identically.
- Decision: all rig types and deformation math live in `packages/rig-core`, a pure TS package with no DOM, used by both.
- Consequences: the export round-trip test can assert pixel-equivalence.

## 003 — Hidden-area fill in two stages (2026-12-06)

- Context: Gate A requires no holes on head turns, but the model gateway arrives later.
- Decision: v1 push-pull fill (non-AI, worker) in Phase 6; v2 model inpainting in Phase 8 with v1 as fallback.
- Consequences: the puppet is complete without any model dependency; AI improves quality instead of being load-bearing.

## 004 — Pre-build spec clarifications (2026-12-06)

Resolved before Phase 0. Where these differ from SPEC.md, this entry wins.

- **Git:** local repo only for now; no remote. CI and Cloudflare Pages config are written in Phase 0 but cannot be
  verified until a remote exists. Phase 0's "CI passes on a PR" is therefore deferred, not dropped.
  **Superseded:** the remote is `github.com/samssj10/anime-workbench`; CI passed on PR #1.
- **Samples:** one original placeholder (SVG, rasterised to `fixtures/placeholder.png`) until Phase 8. Two more
  original samples are added before Gate B so "every sample" in Phase 11 means three. Final art is human-supplied in Phase 13.
- **SVG rasterisation:** Playwright (already approved) screenshots the SVG in a Node script. No `sharp`/`resvg`.
- **Outfits:** keep `outfits: Record<Id, Expression>` as in the spec; `paramOffsets` is ignored for outfits. A separate type is not worth the duplication.
- **Jobs:** `jobs` is not part of the history-tracked document. The store holds `{ project, jobs }`; jobs persist in
  their own IndexedDB store and never pass through `commit()`. SPEC §5's `Project.jobs` is a logical view only.
- **Mesh indices:** `Uint16Array` stays; the mesher asserts < 65,536 vertices per part.
- **Keymap scopes:** every shortcut declares a scope (global, canvas, tray, text-input). Shortcuts are inert inside
  text inputs and editable controls. Space-pan only applies when the canvas has focus.
- **Screenshot baselines:** authoritative baselines are generated on Linux (CI/Playwright image) with a pixel tolerance.
  On Windows, screenshot specs run in compare-only mode with a looser tolerance and never write baselines.
- **Perf gates:** the 5-minute / 16 ms criterion cannot run under SwiftShader. It is a manual measurement on real
  hardware (headed Chromium), recorded with the machine in PROGRESS.md. CI only checks a short synthetic budget.
- **Export parity:** editor vs. player screenshot compared within a small tolerance (premultiplied alpha and atlas padding can differ by a few LSBs).
- **zod and the player size budget:** the `rig.json` zod schema lives in a `rig-core` subpath (`rig-core/schema`) that
  the player does not import; the player uses a small hand-written structural check. Keeps the < 30 KB target honest.
- **Gateway tests:** the Worker is written as a plain `fetch(Request, env)` handler with injected storage, tested in
  Vitest with Web `Request`/`Response`. No `@cloudflare/vitest-pool-workers`. `wrangler dev` is used for manual checks.
- **Tooling approved as infrastructure** (dev-only, not runtime): typescript, vite, @vitejs/plugin-react, eslint,
  typescript-eslint, eslint-plugin-react-hooks, eslint-plugin-jsx-a11y, prettier, @types/*. Avoid cross-env, rimraf and
  npm-run-all2: scripts use `pnpm -r`/`--filter` and small Node `.mjs` files.
- **Windows:** `.gitattributes` forces LF, Prettier `endOfLine: "lf"`, `packageManager` and `engines` pin pnpm/Node,
  and checks such as the secret scan are Node scripts, never `grep`.

## 005 — Hosting on Cloudflare Workers with static assets (2026-12-06)

Supersedes the "Cloudflare Pages" wording in BUILD_PLAN Phase 0 and in entry 004. Based on Cloudflare docs checked 2026-12-06.

- Context: the app is a static SPA plus one edge gateway; the free tier must cover both.
- Decision: deploy `apps/web` as a Worker with static assets (`assets.not_found_handling = "single-page-application"`,
  `preview_urls` on, built by Workers Builds) and `apps/gateway` as a separate Worker. Pages is not deprecated, but one
  toolchain for both is simpler. Static asset requests are free and unlimited; only Worker invocations count toward the
  free 100k requests/day, 10 ms CPU per request.
- Gateway limits (Phase 7): strict 20 jobs/hour per IP via a SQLite-backed Durable Object (free plan allows these only).
  KV holds the demo cache (reads only; free KV allows just 1,000 writes/day, so no counters). The Rate Limiting binding
  only supports 10 s or 60 s windows with approximate per-location counts, so it is at most a burst guard, and its
  free-plan availability is unconfirmed; recheck at implementation time.
- Unconfirmed: Workers Builds free-plan build minutes. Cloudflare account setup is a one-time dashboard step for the user once a remote exists.
- Node: the kit suggests Node 22 LTS; the machine has Node 24.13.1. `engines` will say `>=22`, CI will pin 22.

## 006 — Toolchain versions and workspace layout (2026-12-06)

- Context: the plan asks for project references, ESLint with typescript-eslint and jsx-a11y, and a Vitest workspace.
  Current package metadata (checked 2026-12-06) constrains the choices.
- Decision:
  - **TypeScript 6.0.3**, not 7: typescript-eslint 8 supports `<6.1.0` only.
  - **ESLint 9**, not 10: eslint-plugin-jsx-a11y declares peers up to ESLint 9. Revisit when the plugin supports 10.
  - **Internal packages are consumed from source** (`exports` points at `src/index.ts`; Vite and Vitest transpile them).
    Each package typechecks itself with `tsc --noEmit`, so TypeScript project references are not used. They would
    force emitted declarations for packages that are never published, and add a build step before every typecheck.
  - **Vitest 5 `projects`** in a root `vitest.config.ts` replaces the older `vitest.workspace.ts`; each package owns its config.
  - Prettier ignores the human-authored kit documents (CLAUDE.md, SPEC, BUILD_PLAN, START_HERE, `.claude/`) so they stay as supplied.
  - Lint rules encode CLAUDE.md: no `any`, no `!`, named exports only, no `Date.now`/`Math.random`/`performance.now`
    (inject `Clock`/`Rng`), exhaustive switches.
- Consequences: simpler and faster feedback loops; the player's standalone bundle is still produced by its own Vite
  library build, so the "rig-core only" dependency boundary is checked by the bundle, not by references.

## 007 — Phase 0 dependency and environment notes (2026-12-06)

- **Install scripts:** pnpm 12 blocks dependency build scripts by default. `pnpm-workspace.yaml` allows exactly
  `esbuild` and `workerd` (needed by wrangler). Any new entry needs a stated reason.
- **No extra packages for convenience:** `@cloudflare/workers-types` and `@testing-library/react` are not on the
  approved list, so the gateway uses standard Web types and component tests use `react-dom` + `act`. Ask before adding either.
- **Windows path length:** pnpm's internal files exceed MAX_PATH when the repo lives under a very deep directory
  (seen with a ~150-character temp path). Keep checkouts shallow, e.g. `C:\Users\<name>\Documents\anime-workbench`.
- **CI** was unverified until the remote existed (decision 004); it has since passed on PR #1. The workflow pins Node via `.nvmrc` and pnpm via `packageManager`.

## 008 — Phase 0 review follow-ups (2026-12-06)

- **Determinism lint scope:** the ban on `Date.now`, `performance.now` and `Math.random` applies only to `rig-core`,
  `player`, `apps/web/src/render` and `apps/web/src/rig` (CLAUDE.md rule 8 is about rig and animation code). `src/lib`
  (the real Clock) and the perf HUD are out of scope, so no ad-hoc `eslint-disable` is ever needed.
- **E2E runs against the production build** (`vite build` then `vite preview`) on port 4173 with no server reuse, so a
  stray dev server or stale build can't make tests pass against the wrong code.
- **Axe runs in both colour schemes** because both themes ship and both must meet WCAG AA.
- **`@types/node` is pinned to ^22** to match `engines` and CI's Node 22.
- **`pnpm verify` does not include e2e** (it matches CLAUDE.md's definition); CI runs both. "Verify green" never implies e2e green.
- **Open, needs user approval:** `jsdom`, `globals` and `@eslint/js` were added but are not on the approved list.
  `jsdom` backs a single shell unit test; `globals` and `@eslint/js` are ESLint companions. Pending decision.
- **Phase 7 item:** add the Node-script secret scan to CI (promised in 004).

## 009 — Phase 1 document model and persistence (2026-12-06)

- **History is patches, capped at 200 entries.** Immer `produceWithPatches` entries `{label, patches, inversePatches, at}`.
  Images are `BlobRef`s, so entries stay tiny and serialise as plain JSON. The cap bounds IndexedDB growth; the oldest
  entries drop first. A recipe that produces no patches records nothing, so a drag that ends where it began leaves no
  phantom undo step. Undo, redo and click-to-jump share one `jumpToCursor` path.
- **Pure engine, thin store.** `history.ts` is pure functions over `{project, history}`; `store.ts` wraps them in a
  vanilla Zustand store whose public handle exposes only `getState`/`subscribe`. There is no raw setter, so rule 1 (one
  write path) is enforced by the type, not by convention. Jobs and UI state are separate slices and never enter history.
- **Persistence uses real `idb`, tested with `fake-indexeddb`.** No hand-rolled backend interface: tests exercise the
  production code path. `fake-indexeddb` is a dev-only test double and is approved on staff judgement (no runtime or
  architectural impact). Persistence tests run in the Node environment because Node's `Blob`, `structuredClone` and
  `crypto.subtle` are what it needs.
- **One transaction for document + history + jobs.** A crash cannot leave history that belongs to a different
  document than the one stored, which would corrupt the next undo.
- **Blob GC is conservative.** History and jobs count as references because undo patches embed old hashes. GC
  matches any SHA-256-shaped string rather than whole `BlobRef` objects: Immer emits field-level patches, so
  `texture.hash = h` leaves an inverse patch holding only a bare hash string. Over-retaining is harmless, under-retaining
  loses data. GC also takes `live` roots (the open project, history, jobs) and callers flush autosave first, so blobs in
  the debounce window are never collected. It runs only on project open and delete. **Single-tab assumption:** a second
  tab's unsaved blobs are invisible to it; guarding that needs Web Locks and is deferred.
- **Corrupt history degrades, corrupt document fails.** Unreadable history or jobs are dropped with a warning and the
  project still opens; losing undo is better than losing the character. A damaged document returns a readable error.
- **Referential integrity at the boundary.** The zod schema rejects dangling part ids (root, parent, child) so a bad
  import fails on load instead of crashing the renderer later.
- **Autosave semantics.** Debounced 300 ms (SPEC §3.1) with injected timers, plus a 2 s max wait measured from the
  first unsaved edit so a steady stream of changes (e.g. job progress) cannot starve the save. Opening or switching a project sets a baseline and
  writes nothing (so merely viewing does not reorder the project list); switching away flushes the previous project;
  writes are serialised. Failures go to a required `onError` and the edit stays dirty and is retried with exponential
  backoff (capped at 30 s). `discard(id)` must precede `deleteProject` so a pending write cannot resurrect it;
  `dispose()` flushes. History is not rewritten when only jobs changed. `pagehide` flushing is best effort (the browser
  may abort the async write); the 300 ms window bounds the loss.
- **Lint and zod 4.** Fixed code to satisfy the strict rules rather than weakening any. zod 4's `message` option is
  deprecated, so refinements use `error`.
- **Load-time reconciliation.** In-flight jobs (`queued`/`uploading`/`running`) are restored as `failed` ("Interrupted
  by a reload") so the UI can offer Retry. Stored history is dry-run (undo to start, redo to end, back to the cursor,
  each endpoint re-validated) and discarded with a warning if it does not replay.
- **History failures never throw out of an action.** If applying history fails at runtime, the document is kept,
  history is reset and `onError` is called. An out-of-range `jumpTo` is a caller bug and still throws `RangeError`.
  Undo/redo/jump also prune `selectedPartIds` of parts that no longer exist.
- **Stricter document invariants** (reviewer): ids match their record keys; parent/child links agree; no duplicate
  roots or parents; no parent cycles (they would hang hierarchy traversal); deformers reference real parameters with
  strictly ascending keys; parameters have `min <= max` and an in-range default; expressions reference real parts and
  parameters. zod strips unknown keys on load, so data from a newer app version is not preserved by an older one.
- **Schema/type drift guard.** zod's `optional()` yields `T | undefined`, which `exactOptionalPropertyTypes` rejects,
  so parse results are cast. The cast is sound (zod never emits an explicit `undefined` key) and compile-time guards
  (`projectMatchesSchema`, `jobMatchesSchema`) fail the build if the hand-written types stop satisfying the schemas.
- **Exceptions to CLAUDE.md rule 4:** SHA-256 runs on the main thread via async `SubtleCrypto`, which is native and
  non-blocking, not a pixel loop. Revisit if profiling shows a cost. The store's `setState` is hidden by type only; an
  ESLint restriction outside `doc/` is a Phase 2 follow-up.
- **Phase 0 leftover closed:** `jsdom`, `globals` and `@eslint/js` stay. They are dev-only test/lint companions with no
  runtime impact, which is the class of dependency approved on staff judgement.
