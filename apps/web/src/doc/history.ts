import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from "immer";
import type { Project } from "./types";

enablePatches();

/** One undoable step. Patches (not snapshots) keep entries tiny because images are BlobRefs. */
export interface HistoryEntry {
  label: string;
  patches: Patch[];
  inversePatches: Patch[];
  /** Wall-clock ms when committed; shown in the history panel. */
  at: number;
}

export interface History {
  entries: HistoryEntry[];
  /** Number of entries currently applied. `entries[cursor..]` is the redo stack. */
  cursor: number;
}

export interface Versioned {
  project: Project;
  history: History;
}

export const emptyHistory: History = { entries: [], cursor: 0 };

/** Oldest entries are dropped past this; the base state is simply whatever the oldest kept entry undoes to. */
export const DEFAULT_MAX_HISTORY = 200;

export type Recipe = (draft: Draft<Project>) => void;

/**
 * Applies `recipe` to `project` and records it. A recipe that changes nothing records nothing,
 * so idempotent gestures (e.g. a drag that ends where it began) leave no phantom undo step.
 * Committing while undone discards the redo stack, as in every editor.
 */
export function commitChange(
  state: Versioned,
  label: string,
  recipe: Recipe,
  at: number,
  maxEntries = DEFAULT_MAX_HISTORY,
): Versioned {
  const [project, patches, inversePatches] = produceWithPatches(state.project, recipe);
  if (patches.length === 0) return state;

  const kept = state.history.entries.slice(0, state.history.cursor);
  kept.push({ label, patches, inversePatches, at });
  const cap = Math.max(1, maxEntries);
  const entries = kept.length > cap ? kept.slice(kept.length - cap) : kept;
  return { project, history: { entries, cursor: entries.length } };
}

export function canUndo(history: History): boolean {
  return history.cursor > 0;
}

export function canRedo(history: History): boolean {
  return history.cursor < history.entries.length;
}

export function undoChange(state: Versioned): Versioned {
  return canUndo(state.history) ? jumpToCursor(state, state.history.cursor - 1) : state;
}

export function redoChange(state: Versioned): Versioned {
  return canRedo(state.history) ? jumpToCursor(state, state.history.cursor + 1) : state;
}

/**
 * Moves to `target` applied entries (0 = before the oldest entry, entries.length = latest).
 * Used by undo, redo and the history panel's click-to-jump, so there is one code path.
 */
export function jumpToCursor(state: Versioned, target: number): Versioned {
  const { entries, cursor } = state.history;
  if (!Number.isInteger(target) || target < 0 || target > entries.length) {
    throw new RangeError(
      `History cursor ${String(target)} out of range 0..${String(entries.length)}`,
    );
  }
  if (target === cursor) return state;

  let project = state.project;
  if (target < cursor) {
    for (let i = cursor - 1; i >= target; i--) {
      project = applyPatches(project, entryAt(entries, i).inversePatches);
    }
  } else {
    for (let i = cursor; i < target; i++) {
      project = applyPatches(project, entryAt(entries, i).patches);
    }
  }
  return { project, history: { entries, cursor: target } };
}

function entryAt(entries: HistoryEntry[], index: number): HistoryEntry {
  const entry = entries[index];
  if (!entry) throw new RangeError(`No history entry at ${String(index)}`);
  return entry;
}
