import type { Rng } from "../lib/rng";
import type { Recipe } from "./history";
import type { BlobRef, Part, Project } from "./types";

/** Test-only builders. Not imported by app code. */

export function fakeBlobRef(seed: string, mime: BlobRef["mime"] = "image/png"): BlobRef {
  // Any 64-char lowercase hex string is a valid hash for document-level tests.
  const hash = Array.from({ length: 64 }, (_, i) =>
    ((seed.charCodeAt(i % seed.length) + i) % 16).toString(16),
  ).join("");
  return { hash, width: 64, height: 64, mime };
}

export function makePart(id: string, overrides: Partial<Part> = {}): Part {
  return {
    id,
    name: id,
    parentId: null,
    childIds: [],
    visible: true,
    outline: [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ],
    pivot: [5, 5],
    texture: fakeBlobRef(`tex-${id}`),
    deformers: [],
    ...overrides,
  };
}

export function makeProject(overrides: Partial<Project> = {}): Project {
  const head = makePart("head");
  return {
    version: 1,
    id: "project-1",
    name: "Test",
    canvas: { width: 1024, height: 1024 },
    baseImage: fakeBlobRef("base"),
    parts: { head },
    rootPartIds: ["head"],
    parameters: { angleX: { id: "angleX", name: "Angle X", min: -30, max: 30, default: 0 } },
    expressions: {},
    outfits: {},
    characterCard: [],
    ...overrides,
  };
}

/** Picks a key by a pre-drawn fraction so the rng is consumed outside the recipe (recipes must be replayable). */
function pickKey(record: object, fraction: number): string | undefined {
  const keys = Object.keys(record);
  return keys[Math.floor(fraction * keys.length)];
}

/** A random but always-valid mutation, so property-style tests can chain many of them. */
export function randomRecipe(rng: Rng, step: number): { label: string; recipe: Recipe } {
  const kind = rng.pick([
    "rename",
    "addPart",
    "removePart",
    "toggle",
    "pivot",
    "outline",
    "param",
    "card",
  ] as const);
  switch (kind) {
    case "rename": {
      const name = `Project ${String(step)}-${String(rng.int(0, 999))}`;
      return { label: "Rename project", recipe: (d) => void (d.name = name) };
    }
    case "addPart": {
      const id = `part-${String(step)}`;
      return {
        label: "Add part",
        recipe: (d) => {
          d.parts[id] = makePart(id);
          d.rootPartIds.push(id);
        },
      };
    }
    case "removePart": {
      const pick = rng.next();
      return {
        label: "Remove part",
        recipe: (d) => {
          const id = pickKey(d.parts, pick);
          if (id === undefined) return;
          Reflect.deleteProperty(d.parts, id);
          d.rootPartIds = d.rootPartIds.filter((r) => r !== id);
        },
      };
    }
    case "toggle": {
      const pick = rng.next();
      return {
        label: "Toggle visibility",
        recipe: (d) => {
          const id = pickKey(d.parts, pick);
          const part = id === undefined ? undefined : d.parts[id];
          if (part) part.visible = !part.visible;
        },
      };
    }
    case "pivot": {
      const pick = rng.next();
      const to: [number, number] = [rng.int(0, 1024), rng.int(0, 1024)];
      return {
        label: "Move pivot",
        recipe: (d) => {
          const id = pickKey(d.parts, pick);
          const part = id === undefined ? undefined : d.parts[id];
          if (part) part.pivot = to;
        },
      };
    }
    case "outline": {
      const pick = rng.next();
      const point: [number, number] = [rng.int(0, 1024), rng.int(0, 1024)];
      return {
        label: "Add outline point",
        recipe: (d) => {
          const id = pickKey(d.parts, pick);
          d.parts[id ?? ""]?.outline.push(point);
        },
      };
    }
    case "param": {
      const id = `param-${String(step)}`;
      return {
        label: "Add parameter",
        recipe: (d) => void (d.parameters[id] = { id, name: id, min: 0, max: 1, default: 0 }),
      };
    }
    case "card": {
      const trait = `trait-${String(rng.int(0, 99))}`;
      return { label: "Edit character card", recipe: (d) => void d.characterCard.push(trait) };
    }
  }
}
