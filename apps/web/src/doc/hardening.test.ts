// @vitest-environment node
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFakeClock } from "../lib/clock";
import { createAutosave, type Timers } from "./autosave";
import { collectGarbage, getBlob, putBlob } from "./blobStore";
import { openWorkbenchDb, type WorkbenchDb } from "./db";
import { deleteProject, loadProject, saveProject } from "./persistence";
import { parseProject } from "./schema";
import { createDocStore } from "./store";
import { makePart, makeProject } from "./testing";
import type { BlobRef, Project } from "./types";

let db: WorkbenchDb;
let n = 0;
beforeEach(async () => {
  db = await openWorkbenchDb(`hardening-db-${String(++n)}`);
});
afterEach(() => {
  db.close();
});

const bytes = (text: string): Blob => new Blob([text], { type: "image/png" });
const ref = (hash: string): BlobRef => ({ hash, width: 8, height: 8, mime: "image/png" });
const empty = { entries: [], cursor: 0 };
const rethrow = (e: unknown): never => {
  throw e instanceof Error ? e : new Error(String(e));
};

function manualTimers(): Timers & { fire(): void; scheduled(): number } {
  const queue = new Map<number, () => void>();
  let next = 0;
  return {
    set: (fn) => {
      queue.set(++next, fn);
      return next;
    },
    clear: (h) => {
      queue.delete(h as number);
    },
    fire: () => {
      const fns = [...queue.values()];
      queue.clear();
      fns.forEach((fn) => {
        fn();
      });
    },
    scheduled: () => queue.size,
  };
}

const must = <T>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe("blob GC safety", () => {
  it("keeps a blob that only a commit-produced inverse patch refers to (bare hash string)", async () => {
    const oldHash = await putBlob(db, bytes("old"));
    const newHash = await putBlob(db, bytes("new"));
    const doc = createDocStore();
    doc.open(makeProject({ parts: { head: makePart("head", { texture: ref(oldHash) }) } }));
    // Field-level mutation: Immer's inverse patch stores just the old hash string.
    doc.commit("Swap texture", (d) => {
      const head = d.parts.head;
      if (head) head.texture.hash = newHash;
    });
    const s = doc.store.getState();
    if (!s.project) throw new Error("no project");
    await saveProject(db, { project: s.project, history: s.history, jobs: s.jobs });

    await collectGarbage(db);
    expect(await getBlob(db, oldHash)).toBeDefined();

    const loaded = must(await loadProject(db, s.project.id));
    const restored = createDocStore();
    restored.open(loaded.project, loaded.history);
    restored.undo();
    expect(restored.store.getState().project?.parts.head?.texture.hash).toBe(oldHash);
  });

  it("keeps blobs referenced only by live in-memory state, and drops them otherwise", async () => {
    const fresh = await putBlob(db, bytes("just imported"));
    const live = makeProject({ baseImage: ref(fresh) });
    expect(await collectGarbage(db, [live])).toBe(0);
    expect(await getBlob(db, fresh)).toBeDefined();
    expect(await collectGarbage(db)).toBe(1);
  });
});

describe("autosave resilience", () => {
  it("caps how long a steady stream of edits can defer the save (max wait)", async () => {
    const delays: number[] = [];
    const timers: Timers = {
      set: (_fn, ms) => {
        delays.push(ms);
        return delays.length;
      },
      clear: () => undefined,
    };
    const clock = createFakeClock(0);
    const doc = createDocStore();
    doc.open(makeProject());
    const autosave = createAutosave({ db, doc, timers, clock, onError: rethrow });

    // An edit every 200 ms: each one would restart a plain 300 ms debounce forever.
    for (let i = 0; i < 12; i++) {
      doc.commit("Rename", (d) => {
        d.name = `Edit ${String(i)}`;
      });
      clock.advance(200);
    }

    expect(delays[0]).toBe(300);
    // After 1800 ms of unsaved edits only 200 ms of the 2 s ceiling remain.
    expect(delays[9]).toBe(200);
    expect(delays[10]).toBe(0);
    await autosave.dispose();
  });

  it("discard() stops a pending write from resurrecting a deleted project", async () => {
    const timers = manualTimers();
    const doc = createDocStore();
    doc.open(makeProject());
    const autosave = createAutosave({ db, doc, timers, onError: rethrow });
    await saveProject(db, { project: makeProject(), history: empty, jobs: {} });

    doc.commit("Rename", (d) => {
      d.name = "Edited";
    });
    await autosave.discard("project-1");
    await deleteProject(db, "project-1");
    timers.fire();
    await autosave.flush();

    expect(await db.count("projects")).toBe(0);
    await autosave.dispose();
  });

  it("retries a failed write with backoff and eventually persists the edit", async () => {
    let failuresLeft = 2;
    const flaky = new Proxy(db, {
      get(target, key) {
        if (key === "transaction" && failuresLeft > 0) {
          return () => {
            failuresLeft--;
            throw new Error("quota exceeded");
          };
        }
        const value: unknown = Reflect.get(target, key);
        return typeof value === "function" ? (value as () => unknown).bind(target) : value;
      },
    });
    const timers = manualTimers();
    const errors: unknown[] = [];
    const doc = createDocStore();
    doc.open(makeProject());
    const autosave = createAutosave({
      db: flaky,
      doc,
      timers,
      onError: (e) => errors.push(e),
    });

    doc.commit("Rename", (d) => {
      d.name = "Edited";
    });
    for (let attempt = 0; attempt < 3; attempt++) {
      timers.fire();
      await autosave.flush();
    }

    expect(errors).toHaveLength(2);
    expect(must(await loadProject(db, "project-1")).project.name).toBe("Edited");
    await autosave.dispose();
  });

  it("dispose() flushes pending edits instead of dropping them", async () => {
    const timers = manualTimers();
    const doc = createDocStore();
    doc.open(makeProject());
    const autosave = createAutosave({ db, doc, timers, onError: rethrow });
    doc.commit("Rename", (d) => {
      d.name = "Last words";
    });
    await autosave.dispose();
    expect(must(await loadProject(db, "project-1")).project.name).toBe("Last words");
  });

  it("does not rewrite history when told only jobs changed", async () => {
    const project = makeProject();
    const history = {
      cursor: 1,
      entries: [{ label: "A", at: 1, patches: [], inversePatches: [] }],
    };
    await saveProject(db, { project, history, jobs: {} });
    await saveProject(db, { project, history: empty, jobs: {} }, undefined, {
      writeHistory: false,
    });
    expect(must(await loadProject(db, "project-1")).history.entries).toHaveLength(1);
  });
});

describe("load-time reconciliation", () => {
  it("marks in-flight jobs as failed because no runner survives a reload", async () => {
    const project = makeProject();
    const job = {
      id: "j",
      kind: "fill" as const,
      createdAt: 1,
      state: "running" as const,
      input: {
        prompt: "",
        negativePrompt: "",
        seed: 1,
        strength: 0.5,
        mask: project.baseImage,
        crop: [0, 0, 1, 1] as [number, number, number, number],
      },
    };
    await saveProject(db, { project, history: empty, jobs: { j: job } });
    const restored = must(await loadProject(db, project.id)).jobs.j;
    expect(restored?.state).toBe("failed");
    expect(restored?.state === "failed" && restored.reason).toMatch(/interrupted/i);
  });

  it("discards a well-shaped but inapplicable history instead of throwing on first undo", async () => {
    const project = makeProject();
    await saveProject(db, { project, history: empty, jobs: {} });
    await db.put(
      "history",
      {
        version: 1,
        cursor: 1,
        entries: [
          {
            label: "Bogus",
            at: 1,
            patches: [{ op: "replace", path: ["parts", "nope", "visible"], value: false }],
            inversePatches: [{ op: "replace", path: ["parts", "nope", "visible"], value: true }],
          },
        ],
      },
      project.id,
    );
    const loaded = must(await loadProject(db, project.id));
    expect(loaded.history.entries).toEqual([]);
    expect(loaded.warnings).toHaveLength(1);
  });
});

describe("document invariants", () => {
  const rejects = (p: Project, fragment: string): void => {
    const r = parseProject(p);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(fragment);
  };

  it("rejects parent cycles", () => {
    rejects(
      makeProject({
        parts: {
          a: makePart("a", { parentId: "b", childIds: ["b"] }),
          b: makePart("b", { parentId: "a", childIds: ["a"] }),
        },
        rootPartIds: [],
      }),
      "cycle",
    );
  });

  it("rejects root parts that have a parent", () => {
    rejects(
      makeProject({
        parts: { head: makePart("head"), eye: makePart("eye", { parentId: "head" }) },
        rootPartIds: ["head", "eye"],
      }),
      "root part eye",
    );
  });

  it("rejects deformers on unknown parameters and unsorted keys", () => {
    rejects(
      makeProject({
        parts: {
          head: makePart("head", {
            deformers: [{ kind: "rotate", paramId: "ghost", keys: [] }],
          }),
        },
      }),
      "unknown parameter ghost",
    );
    rejects(
      makeProject({
        parts: {
          head: makePart("head", {
            deformers: [
              {
                kind: "rotate",
                paramId: "angleX",
                keys: [
                  [1, 0],
                  [0, 5],
                ],
              },
            ],
          }),
        },
      }),
      "ascending",
    );
  });

  it("rejects bad parameter ranges and dangling expression keys", () => {
    rejects(
      makeProject({ parameters: { p: { id: "p", name: "p", min: 1, max: 0, default: 0 } } }),
      "min above max",
    );
    rejects(
      makeProject({ parameters: { p: { id: "p", name: "p", min: 0, max: 1, default: 5 } } }),
      "outside its range",
    );
    rejects(
      makeProject({
        expressions: {
          e: {
            id: "e",
            name: "e",
            textures: { ghost: makePart("x").texture },
            paramOffsets: {},
          },
        },
      }),
      "unknown part ghost",
    );
  });

  it("accepts a valid parent/child tree", () => {
    const tree = makeProject({
      parts: {
        head: makePart("head", { childIds: ["eye"] }),
        eye: makePart("eye", { parentId: "head" }),
      },
    });
    expect(parseProject(tree).ok).toBe(true);
  });
});

describe("store robustness", () => {
  it("prunes selection of parts that undo removed", () => {
    const doc = createDocStore();
    doc.open(makeProject());
    doc.commit("Add part", (d) => {
      d.parts.eye = makePart("eye");
      d.rootPartIds.push("eye");
    });
    doc.setUi({ selectedPartIds: ["head", "eye"] });
    doc.undo();
    expect(doc.store.getState().ui.selectedPartIds).toEqual(["head"]);
  });

  it("keeps the document, resets history and reports when history cannot be applied", () => {
    const errors: unknown[] = [];
    const doc = createDocStore({ onError: (e) => errors.push(e) });
    doc.open(makeProject(), {
      cursor: 1,
      entries: [
        {
          label: "Bogus",
          at: 1,
          patches: [],
          inversePatches: [{ op: "replace", path: ["parts", "nope", "visible"], value: true }],
        },
      ],
    });
    doc.undo();
    expect(errors).toHaveLength(1);
    expect(doc.store.getState().history.entries).toEqual([]);
    expect(doc.store.getState().project?.name).toBe("Test");
  });

  it("clamps a non-positive history cap so the document never outruns its history", () => {
    const doc = createDocStore({ maxHistory: 0 });
    doc.open(makeProject());
    doc.commit("Rename", (d) => {
      d.name = "A";
    });
    expect(doc.store.getState().history.entries).toHaveLength(1);
  });
});
