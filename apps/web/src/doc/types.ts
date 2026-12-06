import type { Deformer, Id, Mesh, Parameter, Vec2 } from "@workbench/rig-core";

export type { Deformer, Id, Mesh, Parameter, Vec2 };

/** Reference to an immutable image blob, keyed by the SHA-256 of its encoded bytes. */
export interface BlobRef {
  hash: string;
  width: number;
  height: number;
  mime: "image/png" | "image/webp";
}

export interface Part {
  id: Id;
  /** "head", "eye_l" */
  name: string;
  parentId: Id | null;
  /** Draw order within the parent, back to front. */
  childIds: Id[];
  visible: boolean;
  /** Closed polygon in canvas coordinates. */
  outline: Vec2[];
  pivot: Vec2;
  /** Cut from the base image (or a variant). */
  texture: BlobRef;
  /** Hidden-area fill drawn behind this part. */
  fill?: BlobRef;
  deformers: Deformer[];
}

export interface ReviewFlag {
  check: "palette" | "seam" | "contour";
  partId?: Id;
  score: number;
  threshold: number;
  reason: string;
}

export interface ReviewResult {
  checkedAt: number;
  flags: ReviewFlag[];
}

export interface Expression {
  id: Id;
  /** "Angry" */
  name: string;
  /** partId -> replacement texture */
  textures: Record<Id, BlobRef>;
  paramOffsets: Record<Id, number>;
  sourceJobId?: Id;
  review?: ReviewResult;
}

/**
 * The undoable document. Generation jobs are deliberately not part of it (DECISIONS 004):
 * they are editor state with their own persistence and never pass through `commit()`.
 */
export interface Project {
  version: 1;
  id: Id;
  name: string;
  canvas: { width: number; height: number };
  baseImage: BlobRef;
  parts: Record<Id, Part>;
  /** Draw order at top level, back to front. */
  rootPartIds: Id[];
  parameters: Record<Id, Parameter>;
  expressions: Record<Id, Expression>;
  /** Same shape as expressions, body parts only; `paramOffsets` is ignored. */
  outfits: Record<Id, Expression>;
  /** Fixed traits appended to prompts. */
  characterCard: string[];
}

export interface GenerationJobInput {
  prompt: string;
  negativePrompt: string;
  seed: number;
  strength: number;
  mask: BlobRef;
  crop: [x: number, y: number, w: number, h: number];
}

export type GenerationJob = {
  id: Id;
  kind: "expression" | "outfit" | "fill";
  input: GenerationJobInput;
  createdAt: number;
} & (
  | { state: "queued" | "uploading" | "running" }
  | { state: "done"; candidates: BlobRef[] }
  | { state: "failed"; reason: string }
  | { state: "cancelled" }
);
