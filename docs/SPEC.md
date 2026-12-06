# Anime Character Asset Workbench — Specification

Source of truth for product behaviour. If code and this spec disagree, the spec wins unless a later
entry in `docs/DECISIONS.md` says otherwise.

## 1. Overview

The Workbench is a browser tool that turns one anime character image into a rigged, animated, game-ready
asset set: a live puppet, consistent AI-generated expressions and outfits that slot into the rig, and an
export a game can load.

Pipeline: import → rig parts → animate → generate variants → review consistency → preview in a game scene → export.

### Goals

- A puppet that blinks, breathes and tracks the cursor at a steady 60 fps in the browser.
- Generated expressions and outfits become swappable parts of the same rig, with no manual re-cutting.
- A review view that makes identity drift between variants visible and fixable.
- A UI that feels like a polished game tool: keyboard-first, fast, deliberate microinteractions.
- An export plus a small runtime player, proving the asset is usable outside the editor.

### Non-goals

- Automatic part segmentation (the user draws part outlines).
- A painting app or custom brush engine (a mask brush and a simple touch-up brush are enough).
- Accounts, cloud sync, collaboration, or a real backend (projects live in IndexedDB; one thin gateway calls the model).
- Training or fine-tuning models.

## 2. User journey

Five modes in a fixed top bar: **Rig, Generate, Review, Animate, Export**. Each mode changes tools and side
panels; the canvas and document stay the same. A stage switcher on the canvas toggles Editor / Visual novel / Gacha.

1. **Start a project.** Drop a front-facing character image (PNG/WebP, up to 2048 px) or pick a sample character.
   The image becomes the base layer.
2. **Rig the parts (Rig mode).** Draw an outline around each part with the pen tool: back hair, body, head, face,
   left/right eye, brows, mouth, front hair. Parts appear in a layer tree; drag to set draw order and parenting.
   1. Click **Fill hidden areas**: the app fills what sits behind each part (skin under hair, neck under head)
      so movement never reveals holes. Initially a non-AI push-pull fill; later optionally model inpainting.
   2. Set a pivot per part (neck for the head, hairline for the bangs).
3. **Animate the rig (Animate mode).** Each part gets a mesh automatically. The user scrubs parameter sliders
   (Head X, Head Y, Eye open, Mouth open, Breath) and poses the extremes (keyforms); the app interpolates.
   1. Toggle **Idle**: blink, breathe and cursor tracking play immediately.
4. **Generate variants (Generate mode).** Pick a preset (Happy, Angry, Sad, Surprised, Embarrassed, Eyes closed)
   or type a prompt. The app pre-masks the face parts; the user can adjust the mask.
   1. Four candidates stream into a tray. Hovering a candidate previews it live on the animated puppet.
   2. Accepting one cuts it into the rig's part shapes and saves it as an expression. Outfits work the same
      way with a body mask.
5. **Review consistency (Review mode).** Grid of accepted variants vs. base. Swipe, onion-skin and difference
   views; flagged variants get a warning badge. The user re-masks the drifted area and regenerates only that region.
6. **Preview in a scene.** Visual-novel dialogue scene or gacha card reveal. Script lines like
   `[angry] You're late.` switch expressions; the mouth moves while text types out.
7. **Export (Export mode).** Download a zip: texture atlas, `rig.json`, a sprite of each expression, README.
   A copyable snippet shows the runtime player loading it.

## 3. Feature specs

Each module lists behaviours and a **Done when** test.

### 3.1 Project and import
- Import PNG/WebP up to 2048 × 2048; larger images are downscaled in a worker with a notice.
- Bundled sample characters so the demo works without uploads or an API key.
- Autosave to IndexedDB on every commit (debounced 300 ms); project list on the start screen.
- **Done when:** a reload restores the exact project, including the session's undo history.

### 3.2 Part rigging
- Pen tool: click to add points, drag to curve (curves are flattened to points on commit), Enter to close,
  Esc to cancel. Points snap to the image's alpha edge within 6 px (hold Alt to disable).
- Layer tree: draw order, parenting, visibility, rename (F2). Children inherit parent transforms.
- Pivot tool: drag a crosshair; the part previews a ±15° wobble while dragging.
- Part texture = base image clipped to the outline (outline dilated by 2 px to avoid seams).
- Hidden-area fill: for each part, fill the region it covers on the layer below.
  - v1: push-pull fill (mip-pyramid down-sample of known pixels, up-sample into holes) in a worker.
  - v2 (after the gateway exists): model inpainting, with v1 as fallback.
- **Done when:** an 8–12-part character can be rigged in under 10 minutes, and rotating the head 15° shows no holes.

### 3.3 Mask and generate
- Mask brush (size, hardness, feather); auto-mask from selected parts (union of outlines, dilated 8 px).
- Expression presets and free prompts; 4 candidates per run; cancel any running job.
- Results composited back with the mask feathered over 12 px.
- Hover a candidate to preview it on the live puppet; Enter accepts; keys 1–4 pick (while the tray has focus).
- **Done when:** accepting a "Happy" candidate adds an expression that plays on the animated rig with no manual alignment.

### 3.4 Consistency review
- Grid of variants with base; swipe slider; onion-skin (opacity slider); difference view (shader |a−b|).
- Automatic checks per variant: palette shift per part, seam strength on the mask border, face-contour shift (§6.5).
- Badge on any variant past threshold with a one-line reason; one click jumps to Generate with the area pre-masked.
- **Done when:** a deliberately bad variant (changed eye colour) is flagged without user input.

### 3.5 Live puppet
- Parameters: Head X, Head Y, Body X, Eye open L, Eye open R, Brow, Mouth open, Breath.
- Idle: blink every 2–6 s (10% chance of a double blink), 3.5 s breath sine, head eases toward the cursor
  via a critically damped spring.
- Expressions switch with a 120 ms crossfade, never a hard cut.
- **Done when:** idle runs at 60 fps on a mid-range laptop for 5 minutes with no frame over 16 ms.

### 3.6 Game preview
- Visual-novel scene: background, nameplate, typewriter text, `[expression]` tags, mouth flap while text types.
- Gacha reveal: card flip, rarity glow shader, particle burst, character idles inside the card.
- **Done when:** a 5-line script plays end to end and switches expressions on cue.

### 3.7 Export
- Zip containing `atlas.png`, `rig.json`, `expressions/<name>.png` (flat render at rest pose), `README.md`.
- `packages/player` renders `rig.json` + atlas in any WebGL2 page, no React.
- **Done when:** the exported zip renders identically (screenshot diff within tolerance) in a blank page using only the player.

## 4. Architecture

Static SPA + one edge function.

```text
┌──────────────────────── Browser (static site) ────────────────────────┐
│  React UI shell ──commit()──▶ Document store ──subscribe──▶ WebGL2 renderer │
│  (panels, tools,             (Zustand + Immer patches;      (own rAF loop,  │
│   command palette)            commit, undo, redo)            60 fps)        │
│                                 │        │        │                         │
│                       tasks/results   autosave   enqueue                    │
│                                 ▼        ▼        ▼                         │
│                         Web workers  IndexedDB  Job runner ──HTTPS──┐       │
└─────────────────────────────────────────────────────────────────────┼───────┘
                                                                      ▼
                                       Model gateway (Cloudflare Worker: key, rate limit, demo cache)
                                                                      ▼
                                       Hosted anime SDXL inpainting model (via provider adapter)
```

- All writes go through `commit()`; undo, autosave and the renderer observe the same changes.
- Renderer and workers subscribe to the store and never trigger React renders.
- `packages/rig-core` holds rig types and deformation math, shared by `apps/web/src/render` and `packages/player`.

### Tech stack

| Layer | Choice |
| --- | --- |
| App | Vite, React 19, TypeScript (strict), pnpm workspaces |
| Document state | Zustand + Immer `produceWithPatches` |
| UI primitives | Radix UI, cmdk, CSS Modules + design tokens |
| Rendering | Raw WebGL2 + twgl.js |
| Geometry | simplify-js, cdt2d |
| Workers | Comlink |
| Storage | idb |
| Validation | zod |
| Export | JSZip, maxrects-packer |
| Gateway | Cloudflare Worker (wrangler) |
| Tests | Vitest, Playwright, @axe-core/playwright |

## 5. Data model

```typescript
type Id = string;                  // nanoid
type Vec2 = [number, number];

interface Project {
  version: 1;
  id: Id;
  name: string;
  canvas: { width: number; height: number };
  baseImage: BlobRef;
  parts: Record<Id, Part>;
  rootPartIds: Id[];               // draw order at top level, back to front
  parameters: Record<Id, Parameter>;
  expressions: Record<Id, Expression>;
  outfits: Record<Id, Expression>; // same shape, body parts only
  characterCard: string[];         // fixed traits appended to prompts
  jobs: Record<Id, GenerationJob>; // editor-only, not exported, not in undo history
}

interface Part {
  id: Id;
  name: string;                    // "head", "eye_l"
  parentId: Id | null;
  childIds: Id[];                  // draw order within parent, back to front
  visible: boolean;
  outline: Vec2[];                 // canvas coords, closed polygon
  pivot: Vec2;
  texture: BlobRef;                // cut from base (or variant)
  fill?: BlobRef;                  // hidden-area fill drawn behind this part
  deformers: Deformer[];
}
// Mesh is derived from outline and cached outside the document:
interface Mesh { vertices: Float32Array; uvs: Float32Array; indices: Uint16Array }

type Deformer =
  | { kind: "rotate"; paramId: Id; keys: Array<[value: number, degrees: number]> }
  | { kind: "warp"; paramId: Id; grid: [cols: number, rows: number];   // lattice over the part's bbox
      keys: Array<{ value: number; offsets: Vec2[] }> };               // offsets.length === cols*rows

interface Parameter { id: Id; name: string; min: number; max: number; default: number }

interface Expression {
  id: Id;
  name: string;                    // "Angry"
  textures: Record<Id, BlobRef>;   // partId -> replacement texture
  paramOffsets: Record<Id, number>;
  sourceJobId?: Id;
  review?: ReviewResult;
}

interface ReviewResult {
  checkedAt: number;
  flags: Array<{ check: "palette" | "seam" | "contour"; partId?: Id; score: number; threshold: number; reason: string }>;
}

type GenerationJob = {
  id: Id; kind: "expression" | "outfit" | "fill";
  input: { prompt: string; negativePrompt: string; seed: number; strength: number; mask: BlobRef; crop: [x: number, y: number, w: number, h: number] };
  createdAt: number;
} & (
  | { state: "queued" | "uploading" | "running" }
  | { state: "done"; candidates: BlobRef[] }
  | { state: "failed"; reason: string }
  | { state: "cancelled" }
);

interface BlobRef { hash: string; width: number; height: number; mime: "image/png" | "image/webp" }
```

### Storage
- IndexedDB stores: `projects` (document JSON), `blobs` (Blob by SHA-256 hash), `history` (serialised patch stack per project).
- Blobs are immutable; unreferenced blobs are garbage-collected on project open.

### Export format
- `rig.json`: `version`, parts, meshes (vertices, UVs, indices), deformers, parameters, expressions; texture
  references replaced by atlas rects `{x, y, w, h}`. Validated by a zod schema exported from `rig-core`.
- `atlas.png`: max-rects packing, 2 px padding, power-of-two up to 4096.
- `expressions/<name>.png`: flat render at rest pose.

## 6. Rendering, animation and AI

### 6.1 Mesh generation (worker)
1. Simplify outline (Ramer–Douglas–Peucker, 1.5 px).
2. Add interior points on a 24 px grid inside the polygon.
3. Constrained Delaunay triangulation (cdt2d); discard triangles outside the outline.
4. UV = vertex position ÷ texture size (part textures share the base canvas coordinate space).
Budget: 12-part character meshes in ≤ 50 ms.

### 6.2 Deformation per frame (rig-core, pure)
Depth-first from the roots, for each part:
1. Evaluate each deformer at current parameter values, linearly interpolating between the two nearest keys
   (clamped at the ends).
2. Warp: bilinear interpolation of lattice offsets over the part's rest bbox.
3. Rotate: around the part's pivot.
4. Apply the parent's accumulated rigid transform (rotation + translation; warps stay local), write to the
   part's dynamic vertex buffer.
Budget: < 1 ms for 10,000 vertices in plain TypeScript.

### 6.3 Draw pipeline
1. One program: position, UV, per-part opacity uniform, premultiplied alpha.
2. Back-to-front in tree order; a part's hidden-area fill draws immediately before the part.
3. Expression crossfade: draw outgoing and incoming textures for affected parts, opacity ramped over 120 ms.
4. Post pass to a framebuffer for scene effects (gacha glow, vignette).
5. Handle `webglcontextlost`/`restored`: rebuild all GPU resources from the document.

### 6.4 Generation
Request pipeline: crop to mask bbox + 64 px context → scale long side to 1024 → POST (image, mask, prompt,
negative prompt, seed, strength) to gateway → receive job id → poll/stream candidates → scale back and
composite with 12 px feathered mask → on accept, cut with each affected part's outline.

- `ModelProvider` interface in `apps/gateway` with adapters: `MockProvider` (deterministic fake results — e.g. hue-shift
  and blur inside the mask — used in dev, tests and CI) and one real provider adapter (fal.ai or Replicate;
  confirm current endpoint names and parameters from the provider's docs at implementation time).
- Gateway: holds the key (Worker secret), rate-limits per IP (20 jobs/hour), serves cached results for sample
  characters (demo mode), CORS locked to the app origin.
- Job states: `queued → uploading → running → done`; any earlier state → `cancelled` (Esc) or `failed`
  (network, provider error, 90 s timeout). Failed cards show the reason and a Retry button (new job, same inputs).
  Max 2 concurrent jobs; others queue. Editing stays fully usable while jobs run.
- Consistency levers: character card appended to prompts; strength slider (default 0.65 for expressions,
  0.85 for outfits); seeds n..n+3, reused on regenerate; structure/reference conditioning if the provider supports it.

### 6.5 Review checks (worker)
- **Palette shift:** k-means (k = 4) on each affected part's pixels, base vs. variant; flag if any matched
  dominant colour moves more than ΔE2000 8.
- **Seam strength:** mean gradient magnitude in a 4 px band along the mask border vs. the same band in the base; flag above 1.5×.
- **Contour shift:** IoU of edge maps inside the face region, base vs. variant; flag below 0.9.
Thresholds are configurable constants; tune on real outputs and record final values in DECISIONS.md.

## 7. Interaction design

### Layout
Top bar (modes, project name, job indicator) · left tool strip · centre canvas (pan, zoom, stage switcher) ·
right context panel (layer tree / candidate tray / parameter sliders / review grid) · bottom status line
(zoom, cursor in canvas px, HUD toggle).

### Keyboard shortcuts
| Key | Action |
| --- | --- |
| 1–5 (canvas focused) | Switch mode |
| P / V / M / B | Pen, select, mask brush, touch-up brush |
| Space + drag | Pan |
| ⌘/Ctrl + scroll, + / − | Zoom |
| [ / ] | Brush size |
| Enter / Esc | Confirm / cancel (close outline, accept candidate, cancel job) |
| 1–4 (candidate tray focused) | Pick candidate |
| Arrows / Shift + arrows | Nudge point or pivot 1 / 10 px |
| ⌘/Ctrl + Z, Shift + ⌘/Ctrl + Z | Undo, redo |
| ⌘/Ctrl + K | Command palette |
| I | Toggle idle |
| ` | Toggle perf HUD |

All shortcuts are registered in one keymap registry that also feeds the command palette and a shortcuts help dialog (`?`).

### Undo/redo
- `commit(label, recipe)` with Immer patches; history panel lists labels; click to jump.
- Gestures commit once on pointer up. Generation jobs are not undoable; accepting a candidate is.

### Microinteractions
- Closing an outline: 150 ms tint fill; new part slides into the layer tree.
- Pivot drag: live ±15° wobble.
- Candidate hover: puppet crossfades to that face while still blinking.
- Running jobs: shimmer placeholders with elapsed seconds; results fade in with no layout shift.
- Review badges with a one-line reason; click to regenerate that area.
- Gacha reveal: flip, rarity glow, particles, then idle inside the card.
All motion honours `prefers-reduced-motion`.

### Accessibility
ARIA tree for layers; native range inputs with `aria-valuetext`; arrow-key nudges and number fields for precise
edits; visible focus; landmarks per panel; WCAG AA contrast in both themes; axe scan clean.

## 8. Performance budgets

| Metric | Budget | Measured how |
| --- | --- | --- |
| Frame time, idle puppet | ≤ 8 ms at 1080p | dev HUD (avg, p99, max) |
| Worst frame over 5 min idle | ≤ 16 ms | dev HUD max |
| Drag to pixel | ≤ 1 frame | pointer timestamp vs. next rAF |
| Mesh rebuild after outline edit | ≤ 50 ms | worker round trip |
| Project load, 20 MB textures | ≤ 1 s | click to first frame |
