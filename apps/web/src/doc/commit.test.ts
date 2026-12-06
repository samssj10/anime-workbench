import { describe, expect, it } from "vitest";
import { createFakeClock } from "../lib/clock";
import { createRng } from "../lib/rng";
import { createDocStore } from "./store";
import { makeProject, randomRecipe } from "./testing";
import type { Project } from "./types";

function openedStore(maxHistory?: number) {
  const clock = createFakeClock(1000);
  const doc = createDocStore({ clock, ...(maxHistory === undefined ? {} : { maxHistory }) });
  doc.open(makeProject());
  return { doc, clock };
}

const project = (doc: ReturnType<typeof createDocStore>): Project => {
  const p = doc.store.getState().project;
  if (!p) throw new Error("no project open");
  return p;
};

describe("commit / undo / redo", () => {
  it("round-trips 20 seeded random recipes: undo all, then redo all, deep-equal at every step", () => {
    for (const seed of [1, 7, 42]) {
      const rng = createRng(seed);
      const { doc } = openedStore();
      const snapshots: Project[] = [project(doc)];

      for (let step = 0; step < 20; step++) {
        const { label, recipe } = randomRecipe(rng, step);
        const before = doc.store.getState().history.entries.length;
        doc.commit(label, recipe);
        // A recipe may legitimately be a no-op (e.g. removing from an empty record): no entry, no snapshot.
        if (doc.store.getState().history.entries.length > before) snapshots.push(project(doc));
      }

      // snapshots[i] is the document after i applied entries.
      const applied = doc.store.getState().history.cursor;
      expect(applied).toBe(snapshots.length - 1);
      expect(applied).toBeGreaterThan(10);

      for (let i = applied - 1; i >= 0; i--) {
        doc.undo();
        expect(project(doc)).toEqual(snapshots[i]);
      }

      for (let i = 1; i <= applied; i++) {
        doc.redo();
        expect(project(doc)).toEqual(snapshots[i]);
      }
      expect(project(doc)).toEqual(snapshots[snapshots.length - 1]);
    }
  });

  it("records nothing for a recipe that changes nothing", () => {
    const { doc } = openedStore();
    doc.commit("Noop", () => undefined);
    doc.commit("Same value", (d) => void (d.name = "Test"));
    expect(doc.store.getState().history.entries).toHaveLength(0);
  });

  it("labels entries and stamps them from the injected clock", () => {
    const { doc, clock } = openedStore();
    doc.commit("Rename", (d) => void (d.name = "A"));
    clock.advance(500);
    doc.commit("Rename again", (d) => void (d.name = "B"));
    const { entries } = doc.store.getState().history;
    expect(entries.map((e) => [e.label, e.at])).toEqual([
      ["Rename", 1000],
      ["Rename again", 1500],
    ]);
  });

  it("discards the redo stack when committing after an undo", () => {
    const { doc } = openedStore();
    doc.commit("A", (d) => void (d.name = "A"));
    doc.commit("B", (d) => void (d.name = "B"));
    doc.undo();
    doc.commit("C", (d) => void (d.name = "C"));
    const { entries, cursor } = doc.store.getState().history;
    expect(entries.map((e) => e.label)).toEqual(["A", "C"]);
    expect(cursor).toBe(2);
    doc.redo();
    expect(project(doc).name).toBe("C");
  });

  it("jumps to any history entry in either direction", () => {
    const { doc } = openedStore();
    for (const name of ["A", "B", "C", "D"])
      doc.commit(`Rename ${name}`, (d) => void (d.name = name));
    doc.jumpTo(1);
    expect(project(doc).name).toBe("A");
    doc.jumpTo(4);
    expect(project(doc).name).toBe("D");
    doc.jumpTo(0);
    expect(project(doc).name).toBe("Test");
    expect(() => {
      doc.jumpTo(9);
    }).toThrow(RangeError);
  });

  it("undo and redo at the ends are no-ops", () => {
    const { doc } = openedStore();
    const before = doc.store.getState();
    doc.undo();
    doc.redo();
    expect(doc.store.getState()).toBe(before);
  });

  it("caps history, dropping the oldest entries", () => {
    const { doc } = openedStore(3);
    for (const name of ["A", "B", "C", "D", "E"])
      doc.commit(`Rename ${name}`, (d) => void (d.name = name));
    const { entries, cursor } = doc.store.getState().history;
    expect(entries.map((e) => e.label)).toEqual(["Rename C", "Rename D", "Rename E"]);
    expect(cursor).toBe(3);
    doc.jumpTo(0);
    expect(project(doc).name).toBe("B");
  });

  it("does not mutate previous states (structural sharing, frozen output)", () => {
    const { doc } = openedStore();
    const before = project(doc);
    doc.commit("Add part", (d) => void d.characterCard.push("x"));
    expect(before.characterCard).toEqual([]);
    expect(Object.isFrozen(project(doc))).toBe(true);
  });
});

describe("what is not history", () => {
  it("keeps jobs and UI state out of the document and out of history", () => {
    const { doc } = openedStore();
    doc.upsertJob({
      id: "job-1",
      kind: "fill",
      createdAt: 1,
      state: "running",
      input: {
        prompt: "",
        negativePrompt: "",
        seed: 1,
        strength: 0.5,
        mask: project(doc).baseImage,
        crop: [0, 0, 1, 1],
      },
    });
    doc.setUi({ selectedPartIds: ["head"] });

    const state = doc.store.getState();
    expect(state.history.entries).toHaveLength(0);
    expect("jobs" in (state.project ?? {})).toBe(false);

    doc.commit("Rename", (d) => void (d.name = "A"));
    doc.undo();
    expect(doc.store.getState().jobs["job-1"]?.state).toBe("running");
    expect(doc.store.getState().ui.selectedPartIds).toEqual(["head"]);
    for (const entry of doc.store.getState().history.entries) {
      expect(JSON.stringify(entry.patches)).not.toContain("job-1");
    }
  });

  it("ignores history actions when no project is open", () => {
    const doc = createDocStore();
    doc.commit("Nothing", () => undefined);
    doc.undo();
    expect(doc.store.getState().project).toBeNull();
  });
});
