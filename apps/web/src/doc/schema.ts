import { z } from "zod";
import type { GenerationJob, Project } from "./types";

const vec2 = z.tuple([z.number(), z.number()]);

const blobRef = z.object({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  mime: z.enum(["image/png", "image/webp"]),
});

const rotateDeformer = z.object({
  kind: z.literal("rotate"),
  paramId: z.string(),
  keys: z.array(z.tuple([z.number(), z.number()])),
});

const warpDeformer = z
  .object({
    kind: z.literal("warp"),
    paramId: z.string(),
    grid: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    keys: z.array(z.object({ value: z.number(), offsets: z.array(vec2) })),
  })
  .refine((d) => d.keys.every((k) => k.offsets.length === d.grid[0] * d.grid[1]), {
    error: "warp offsets must have cols * rows entries",
  });

const part = z.object({
  id: z.string(),
  name: z.string(),
  parentId: z.string().nullable(),
  childIds: z.array(z.string()),
  visible: z.boolean(),
  outline: z.array(vec2),
  pivot: vec2,
  texture: blobRef,
  fill: blobRef.optional(),
  deformers: z.array(z.discriminatedUnion("kind", [rotateDeformer, warpDeformer])),
});

const parameter = z.object({
  id: z.string(),
  name: z.string(),
  min: z.number(),
  max: z.number(),
  default: z.number(),
});

const reviewResult = z.object({
  checkedAt: z.number(),
  flags: z.array(
    z.object({
      check: z.enum(["palette", "seam", "contour"]),
      partId: z.string().optional(),
      score: z.number(),
      threshold: z.number(),
      reason: z.string(),
    }),
  ),
});

const expression = z.object({
  id: z.string(),
  name: z.string(),
  textures: z.record(z.string(), blobRef),
  paramOffsets: z.record(z.string(), z.number()),
  sourceJobId: z.string().optional(),
  review: reviewResult.optional(),
});

/** Boundary validation for anything read from IndexedDB or an imported file. */
export const projectSchema = z
  .object({
    version: z.literal(1),
    id: z.string(),
    name: z.string(),
    canvas: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }),
    baseImage: blobRef,
    parts: z.record(z.string(), part),
    rootPartIds: z.array(z.string()),
    parameters: z.record(z.string(), parameter),
    expressions: z.record(z.string(), expression),
    outfits: z.record(z.string(), expression),
    characterCard: z.array(z.string()),
  })
  .superRefine((p, ctx) => {
    // A malformed tree would crash or hang the renderer far from the cause (a cycle loops hierarchy
    // traversal forever), so every structural invariant is rejected at the door with a path.
    const fail = (message: string): void => {
      ctx.addIssue({ code: "custom", message });
    };
    const has = (record: object, id: string): boolean => Object.hasOwn(record, id);

    const seenRoots = new Set<string>();
    for (const id of p.rootPartIds) {
      if (!has(p.parts, id)) fail(`rootPartIds references unknown part ${id}`);
      else if (p.parts[id]?.parentId !== null) fail(`root part ${id} must not have a parent`);
      if (seenRoots.has(id)) fail(`rootPartIds lists ${id} twice`);
      seenRoots.add(id);
    }

    const parentOf = new Map<string, string>();
    for (const [key, pt] of Object.entries(p.parts)) {
      if (key !== pt.id) fail(`part keyed ${key} has id ${pt.id}`);
      for (const childId of pt.childIds) {
        if (!has(p.parts, childId))
          fail(`part ${pt.id}.childIds references unknown part ${childId}`);
        else if (p.parts[childId]?.parentId !== pt.id)
          fail(`part ${childId} is a child of ${pt.id} but disagrees`);
        if (parentOf.has(childId)) fail(`part ${childId} has more than one parent`);
        parentOf.set(childId, pt.id);
      }
      if (pt.parentId !== null) {
        if (!has(p.parts, pt.parentId))
          fail(`part ${pt.id}.parentId references unknown part ${pt.parentId}`);
        else if (!p.parts[pt.parentId]?.childIds.includes(pt.id))
          fail(`part ${pt.id} is not listed in its parent's childIds`);
      }
      for (const d of pt.deformers) {
        if (!has(p.parameters, d.paramId))
          fail(`part ${pt.id} has a deformer on unknown parameter ${d.paramId}`);
        const values = d.keys.map((k) => (Array.isArray(k) ? k[0] : k.value));
        if (values.some((v, i) => i > 0 && v <= (values[i - 1] ?? v)))
          fail(`part ${pt.id} deformer keys must be strictly ascending`);
      }
    }
    for (const id of Object.keys(p.parts)) {
      // Walking up must terminate; more steps than parts means a cycle.
      let cursor: string | undefined = id;
      for (let steps = 0; cursor !== undefined && steps <= Object.keys(p.parts).length; steps++)
        cursor = p.parts[cursor]?.parentId ?? undefined;
      if (cursor !== undefined) {
        fail(`part ${id} is part of a parent cycle`);
        break;
      }
    }

    for (const [key, param] of Object.entries(p.parameters)) {
      if (key !== param.id) fail(`parameter keyed ${key} has id ${param.id}`);
      if (param.min > param.max) fail(`parameter ${param.id} has min above max`);
      if (param.default < param.min || param.default > param.max)
        fail(`parameter ${param.id} default is outside its range`);
    }

    for (const [kind, set] of [
      ["expression", p.expressions],
      ["outfit", p.outfits],
    ] as const) {
      for (const [key, e] of Object.entries(set)) {
        if (key !== e.id) fail(`${kind} keyed ${key} has id ${e.id}`);
        for (const partId of Object.keys(e.textures))
          if (!has(p.parts, partId)) fail(`${kind} ${e.id} replaces unknown part ${partId}`);
        for (const paramId of Object.keys(e.paramOffsets))
          if (!has(p.parameters, paramId))
            fail(`${kind} ${e.id} offsets unknown parameter ${paramId}`);
      }
    }
  });

const jobInput = z.object({
  prompt: z.string(),
  negativePrompt: z.string(),
  seed: z.number(),
  strength: z.number(),
  mask: blobRef,
  crop: z.tuple([z.number(), z.number(), z.number(), z.number()]),
});

const jobBase = {
  id: z.string(),
  kind: z.enum(["expression", "outfit", "fill"]),
  input: jobInput,
  createdAt: z.number(),
};

export const generationJobSchema = z.discriminatedUnion("state", [
  z.object({ ...jobBase, state: z.enum(["queued", "uploading", "running"]) }),
  z.object({ ...jobBase, state: z.literal("done"), candidates: z.array(blobRef) }),
  z.object({ ...jobBase, state: z.literal("failed"), reason: z.string() }),
  z.object({ ...jobBase, state: z.literal("cancelled") }),
]);

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

function describe(error: z.ZodError): string {
  const first = error.issues[0];
  const where = first && first.path.length > 0 ? ` at ${first.path.join(".")}` : "";
  return `${first?.message ?? "Invalid data"}${where}`;
}

// zod models `fill?: BlobRef` as `BlobRef | undefined`, which `exactOptionalPropertyTypes` rejects,
// so parsed data needs a cast. It is sound (zod never emits an explicit undefined key), and the
// guards below make the compiler fail if the hand-written types and schemas drift apart.
export const projectMatchesSchema: Project extends z.input<typeof projectSchema> ? true : never =
  true;
export const jobMatchesSchema: GenerationJob extends z.input<typeof generationJobSchema>
  ? true
  : never = true;

export function parseProject(input: unknown): ParseResult<Project> {
  const result = projectSchema.safeParse(input);
  return result.success
    ? { ok: true, value: result.data as Project }
    : { ok: false, error: describe(result.error) };
}

export function parseJob(input: unknown): ParseResult<GenerationJob> {
  const result = generationJobSchema.safeParse(input);
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, error: describe(result.error) };
}
