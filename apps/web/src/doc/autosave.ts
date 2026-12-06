import { wallClock, type Clock } from "../lib/clock";
import type { WorkbenchDb } from "./db";
import { saveProject, type Snapshot } from "./persistence";
import type { DocState, DocStore } from "./store";

/** Injectable so tests can drive the debounce without real time. */
export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

export interface AutosaveOptions {
  db: WorkbenchDb;
  doc: DocStore;
  /** Required: a failed save must reach the user (toast system, Phase 2), never vanish. */
  onError: (error: unknown) => void;
  debounceMs?: number;
  /** Longest an edit may stay unsaved however busy the user is; keeps the debounce from starving. */
  maxWaitMs?: number;
  clock?: Clock;
  timers?: Timers;
}

export interface Autosave {
  /** Saves any pending change now. Best effort on `pagehide`: the browser may abort the async write. */
  flush(): Promise<void>;
  /**
   * Drops any pending write for this project and waits for one already running. Call before
   * `deleteProject`, otherwise a pending debounce would recreate the project afterwards.
   */
  discard(projectId: string): Promise<void>;
  /** Stops listening and flushes what is pending, so disposing never loses edits. */
  dispose(): Promise<void>;
}

const snapshotOf = (s: DocState): Snapshot | null =>
  s.project ? { project: s.project, history: s.history, jobs: s.jobs } : null;

const MAX_RETRY_MS = 30_000;

/**
 * Debounced persistence of the open project (SPEC §3.1: 300 ms), with a 2 s ceiling from the first
 * unsaved edit so continuous activity (e.g. job progress ticks) cannot postpone saving forever.
 *
 * Opening or switching projects is not a change: it sets a baseline and writes nothing, so merely
 * viewing a project doesn't reorder the project list. Callers that create a project save it once
 * explicitly with `saveProject`. Switching away flushes the previous project first.
 *
 * A failed write is reported through `onError` and retried with exponential backoff (capped), so a
 * transient failure such as a quota blip does not silently lose the user's last edits.
 */
export function createAutosave({
  db,
  doc,
  onError,
  debounceMs = 300,
  maxWaitMs = 2000,
  clock = wallClock,
  timers = realTimers,
}: AutosaveOptions): Autosave {
  let pending: Snapshot | null = null;
  let handle: unknown = null;
  let inFlight: Promise<void> = Promise.resolve();
  let previous = doc.store.getState();
  let failures = 0;
  // When the oldest unsaved edit happened; bounds how long the debounce can keep deferring a save.
  let dirtySince: number | null = null;
  // History is only rewritten when it changed since the last successful save of that project.
  let savedHistory: { id: string; history: Snapshot["history"] } | null = null;

  const schedule = (ms: number): void => {
    if (handle !== null) timers.clear(handle);
    handle = timers.set(() => void flush(), ms);
  };

  const write = (snapshot: Snapshot): Promise<void> => {
    // Serialised so an older snapshot can never land after a newer one.
    inFlight = inFlight.then(async () => {
      const writeHistory =
        savedHistory?.id !== snapshot.project.id || savedHistory.history !== snapshot.history;
      try {
        await saveProject(db, snapshot, clock, { writeHistory });
        savedHistory = { id: snapshot.project.id, history: snapshot.history };
        failures = 0;
      } catch (error) {
        onError(error);
        // Keep the work dirty unless something newer has already replaced it.
        pending ??= snapshot;
        failures++;
        schedule(Math.min(debounceMs * 2 ** failures, MAX_RETRY_MS));
      }
    });
    return inFlight;
  };

  const flush = (): Promise<void> => {
    if (handle !== null) timers.clear(handle);
    handle = null;
    dirtySince = null;
    const snapshot = pending;
    pending = null;
    return snapshot ? write(snapshot) : inFlight;
  };

  const unsubscribe = doc.store.subscribe((state) => {
    const before = previous;
    previous = state;

    if (before.project && before.project.id !== state.project?.id) void flush();
    if (!state.project || state.project.id !== before.project?.id) return;
    if (
      state.project === before.project &&
      state.history === before.history &&
      state.jobs === before.jobs
    )
      return;

    const now = clock.now();
    dirtySince ??= now;
    pending = snapshotOf(state);
    schedule(Math.min(debounceMs, Math.max(0, dirtySince + maxWaitMs - now)));
  });

  return {
    flush,
    discard: (projectId) => {
      if (pending?.project.id === projectId) {
        pending = null;
        dirtySince = null;
        if (handle !== null) timers.clear(handle);
        handle = null;
      }
      return inFlight;
    },
    dispose: () => {
      unsubscribe();
      return flush();
    },
  };
}
