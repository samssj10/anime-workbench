// @vitest-environment node
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeClock } from "../lib/clock";
import { createRng } from "../lib/rng";
import { createAutosave, type Timers } from "./autosave";
import { collectGarbage, getBlob, putBlob } from "./blobStore";
import { openWorkbenchDb, type WorkbenchDb } from "./db";
import { deleteProject, listProjects, loadProject, openProject, saveProject } from "./persistence";
import { createDocStore } from "./store";
import { makePart, makeProject, randomRecipe } from "./testing";
import type { BlobRef } from "./types";

let db: WorkbenchDb;
let n = 0;

beforeEach(async () => {
  db = await openWorkbenchDb(`test-db-${String(++n)}`);
});
afterEach(() => {
  db.close();
});

const bytes = (text: string): Blob => new Blob([text], { type: "image/png" });
const refFor = (hash: string): BlobRef => ({ hash, width: 8, height: 8, mime: "image/png" });

function manualTimers(): Timers & { fire(): void; scheduled(): number } {
  const queue = new Map<number, () => void>();
  let next = 0;
  return {
    set: (fn) => {
      queue.set(++next, fn);
      return next;
    },
    clear: (h) => void queue.delete(h as number),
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

describe("persistence round-trip", () => {
  it("restores document, history and jobs exactly, and undo still works after reload", async () => {
    const rng = createRng(99);
    const doc = createDocStore({ clock: createFakeClock(5) });
    doc.open(makeProject());
    for (let i = 0; i < 20; i++) {
      const { label, recipe } = randomRecipe(rng, i);
      doc.commit(label, recipe);
    }
    doc.undo();
    doc.undo();
    const saved = doc.store.getState();
    if (!saved.project) throw new Error("expected project");

    await saveProject(db, { project: saved.project, history: saved.history, jobs: saved.jobs });
    const loaded = await loadProject(db, saved.project.id);

    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.value.project).toEqual(saved.project);
    expect(loaded.value.history).toEqual(saved.history);
    expect(loaded.value.warnings).toEqual([]);

    // The restored history must be usable, not just equal.
    const restored = createDocStore();
    restored.open(loaded.value.project, loaded.value.history, loaded.value.jobs);
    restored.redo();
    doc.redo();
    expect(restored.store.getState().project).toEqual(doc.store.getState().project);
  });

  it("keeps jobs in their own store and restores them", async () => {
    const project = makeProject();
    const job = {
      id: "job-1",
      kind: "expression" as const,
      createdAt: 1,
      state: "failed" as const,
      reason: "provider timeout",
      input: {
        prompt: "p",
        negativePrompt: "",
        seed: 3,
        strength: 0.6,
        mask: project.baseImage,
        crop: [0, 0, 8, 8] as [number, number, number, number],
      },
    };
    await saveProject(db, { project, history: { entries: [], cursor: 0 }, jobs: { "job-1": job } });
    expect(await db.get("projects", project.id)).not.toHaveProperty("project.jobs");
    const loaded = await loadProject(db, project.id);
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.value.jobs["job-1"]).toEqual(job);
  });

  it("rejects a damaged project with a readable error", async () => {
    await db.put("projects", { project: { version: 1, id: "bad" }, savedAt: 1 }, "bad");
    const loaded = await loadProject(db, "bad");
    expect(loaded.ok).toBe(false);
    if (!loaded.ok) expect(loaded.error).toMatch(/damaged/i);
  });

  it("rejects a project whose part tree has dangling ids", async () => {
    const project = makeProject({ rootPartIds: ["head", "ghost"] });
    await saveProject(db, { project, history: { entries: [], cursor: 0 }, jobs: {} });
    const loaded = await loadProject(db, project.id);
    expect(loaded.ok).toBe(false);
    if (!loaded.ok) expect(loaded.error).toContain("ghost");
  });

  it("drops corrupt history with a warning but still opens the project", async () => {
    const project = makeProject();
    await saveProject(db, { project, history: { entries: [], cursor: 0 }, jobs: {} });
    await db.put("history", { version: 1, cursor: 3, entries: [] }, project.id);
    const loaded = await loadProject(db, project.id);
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.value.project).toEqual(project);
    expect(loaded.value.history.entries).toEqual([]);
    expect(loaded.value.warnings).toHaveLength(1);
  });

  it("lists projects newest first and deletes them with their history", async () => {
    const clock = createFakeClock(100);
    const a = makeProject({ id: "a", name: "Alpha" });
    const b = makeProject({ id: "b", name: "Beta" });
    const empty = { entries: [], cursor: 0 };
    await saveProject(db, { project: a, history: empty, jobs: {} }, clock);
    clock.advance(10);
    await saveProject(db, { project: b, history: empty, jobs: {} }, clock);

    expect((await listProjects(db)).map((p) => p.name)).toEqual(["Beta", "Alpha"]);

    await deleteProject(db, "b");
    expect((await listProjects(db)).map((p) => p.id)).toEqual(["a"]);
    expect(await db.get("history", "b")).toBeUndefined();
    expect(await db.get("jobs", "b")).toBeUndefined();
  });
});

describe("blob store", () => {
  it("stores by content hash and dedupes", async () => {
    const h1 = await putBlob(db, bytes("same"));
    const h2 = await putBlob(db, bytes("same"));
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(await db.count("blobs")).toBe(1);
    expect(await (await getBlob(db, h1))?.text()).toBe("same");
  });

  it("collects unreferenced blobs on open but keeps ones only history or jobs still need", async () => {
    const used = await putBlob(db, bytes("used"));
    const onlyInUndo = await putBlob(db, bytes("old texture"));
    const orphan = await putBlob(db, bytes("orphan"));

    const project = makeProject({ parts: { head: makePart("head", { texture: refFor(used) }) } });
    // An undo step that swaps the texture back to `onlyInUndo`.
    const history = {
      cursor: 1,
      entries: [
        {
          label: "Swap texture",
          at: 1,
          patches: [
            { op: "replace" as const, path: ["parts", "head", "texture"], value: refFor(used) },
          ],
          inversePatches: [
            {
              op: "replace" as const,
              path: ["parts", "head", "texture"],
              value: refFor(onlyInUndo),
            },
          ],
        },
      ],
    };
    await saveProject(db, { project, history, jobs: {} });

    const loaded = await openProject(db, project.id);
    expect(loaded.ok).toBe(true);
    expect(await getBlob(db, orphan)).toBeUndefined();
    expect(await getBlob(db, used)).toBeDefined();
    expect(await getBlob(db, onlyInUndo)).toBeDefined();
  });

  it("frees a deleted project's blobs but not ones another project shares", async () => {
    const shared = await putBlob(db, bytes("shared"));
    const mine = await putBlob(db, bytes("mine"));
    const empty = { entries: [], cursor: 0 };
    const a = makeProject({ id: "a", baseImage: refFor(shared) });
    const b = makeProject({
      id: "b",
      baseImage: refFor(shared),
      parts: { head: makePart("head", { texture: refFor(mine) }) },
    });
    await saveProject(db, { project: a, history: empty, jobs: {} });
    await saveProject(db, { project: b, history: empty, jobs: {} });

    await deleteProject(db, "b");
    expect(await getBlob(db, shared)).toBeDefined();
    expect(await getBlob(db, mine)).toBeUndefined();
    expect(await collectGarbage(db)).toBe(0);
  });
});

describe("autosave", () => {
  const settle = async (autosave: { flush(): Promise<void> }): Promise<void> => autosave.flush();

  beforeEach(() => vi.useRealTimers());

  it("debounces many commits into one write and persists the latest state", async () => {
    const timers = manualTimers();
    const doc = createDocStore();
    doc.open(makeProject());
    const autosave = createAutosave({
      db,
      doc,
      timers,
      onError: (e) => {
        throw e;
      },
    });

    doc.commit("A", (d) => void (d.name = "A"));
    doc.commit("B", (d) => void (d.name = "B"));
    doc.commit("C", (d) => void (d.name = "C"));
    expect(timers.scheduled()).toBe(1);
    expect(await db.count("projects")).toBe(0);

    timers.fire();
    await settle(autosave);
    const loaded = await loadProject(db, "project-1");
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.value.project.name).toBe("C");
    expect(loaded.value.history.entries.map((e) => e.label)).toEqual(["A", "B", "C"]);
    await autosave.dispose();
  });

  it("does not write on open, and ignores transient UI changes", async () => {
    const timers = manualTimers();
    const doc = createDocStore();
    const autosave = createAutosave({
      db,
      doc,
      timers,
      onError: (e) => {
        throw e;
      },
    });
    doc.open(makeProject());
    doc.setUi({ selectedPartIds: ["head"] });
    expect(timers.scheduled()).toBe(0);
    await settle(autosave);
    expect(await db.count("projects")).toBe(0);
    await autosave.dispose();
  });

  it("flushes the previous project when another is opened", async () => {
    const timers = manualTimers();
    const doc = createDocStore();
    doc.open(makeProject({ id: "one" }));
    const autosave = createAutosave({
      db,
      doc,
      timers,
      onError: (e) => {
        throw e;
      },
    });
    doc.commit("Rename", (d) => void (d.name = "Edited"));
    doc.open(makeProject({ id: "two" }));
    await settle(autosave);
    const one = await loadProject(db, "one");
    if (!one.ok) throw new Error(one.error);
    expect(one.value.project.name).toBe("Edited");
    await autosave.dispose();
  });

  it("reports save failures through onError instead of swallowing them", async () => {
    const timers = manualTimers();
    const doc = createDocStore();
    doc.open(makeProject());
    const errors: unknown[] = [];
    const autosave = createAutosave({ db, doc, timers, onError: (e) => errors.push(e) });
    doc.commit("Rename", (d) => void (d.name = "X"));
    db.close();
    timers.fire();
    await settle(autosave);
    expect(errors).toHaveLength(1);
    await autosave.dispose();
    db = await openWorkbenchDb(`test-db-reopen-${String(++n)}`); // so afterEach can close cleanly
  });
});
