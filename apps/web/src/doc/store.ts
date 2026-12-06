import { createStore, type StoreApi } from "zustand/vanilla";
import { wallClock, type Clock } from "../lib/clock";
import {
  DEFAULT_MAX_HISTORY,
  commitChange,
  emptyHistory,
  jumpToCursor,
  redoChange,
  undoChange,
  type History,
  type Recipe,
} from "./history";
import type { GenerationJob, Id, Project } from "./types";

/** Transient editor state: never persisted with the document, never undoable. */
export interface UiState {
  selectedPartIds: Id[];
}

export interface DocState {
  /** Undoable document. Replaced only by the actions below. */
  project: Project | null;
  history: History;
  /** Editor-only generation jobs (DECISIONS 004). Not in history, not exported. */
  jobs: Readonly<Record<Id, GenerationJob>>;
  ui: UiState;
}

export interface DocStore {
  /** Read/subscribe handle. Intentionally exposes no setter: all writes go through the actions. */
  readonly store: Pick<StoreApi<DocState>, "getState" | "subscribe">;
  /** Loads a project (and optionally its history), resetting jobs and UI. */
  readonly open: (project: Project, history?: History, jobs?: Record<Id, GenerationJob>) => void;
  readonly close: () => void;
  /** The single write path for the document (CLAUDE.md rule 1). */
  readonly commit: (label: string, recipe: Recipe) => void;
  readonly undo: () => void;
  readonly redo: () => void;
  readonly jumpTo: (cursor: number) => void;
  readonly upsertJob: (job: GenerationJob) => void;
  readonly removeJob: (id: Id) => void;
  readonly setUi: (patch: Partial<UiState>) => void;
}

/** Placeholder until the notice system exists; never swallows the error. */
function reportToConsole(error: unknown): void {
  console.error("History could not be applied", error);
}

const initialUi: UiState = { selectedPartIds: [] };

export interface DocStoreOptions {
  clock?: Clock;
  maxHistory?: number;
  /** Called when history cannot be applied. The app wires this to the toast system (Phase 2). */
  onError?: (error: unknown) => void;
}

export function createDocStore({
  clock = wallClock,
  maxHistory = DEFAULT_MAX_HISTORY,
  onError = reportToConsole,
}: DocStoreOptions = {}): DocStore {
  const store = createStore<DocState>(() => ({
    project: null,
    history: emptyHistory,
    jobs: {},
    ui: initialUi,
  }));

  /**
   * Runs a history transition against the open project; a no-op when none is open. If history
   * cannot be applied (corrupt entries) the document is kept, history is reset so the user is not
   * stuck, and the failure is reported rather than thrown out of a UI action.
   */
  const withProject = (
    step: (project: Project, history: History) => { project: Project; history: History },
  ): void => {
    const { project, history, ui } = store.getState();
    if (!project) return;
    let next: { project: Project; history: History };
    try {
      next = step(project, history);
    } catch (error) {
      store.setState({ history: emptyHistory });
      onError(error);
      return;
    }
    if (next.project === project && next.history === history) return;
    // Undo can remove a part; a selection pointing at it would dangle.
    const selectedPartIds = ui.selectedPartIds.filter((id) =>
      Object.hasOwn(next.project.parts, id),
    );
    store.setState({
      ...next,
      ...(selectedPartIds.length === ui.selectedPartIds.length
        ? {}
        : { ui: { ...ui, selectedPartIds } }),
    });
  };

  return {
    store,
    open: (project, history = emptyHistory, jobs = {}) => {
      store.setState({ project, history, jobs, ui: initialUi });
    },
    close: () => {
      store.setState({ project: null, history: emptyHistory, jobs: {}, ui: initialUi });
    },
    commit: (label, recipe) => {
      withProject((project, history) =>
        commitChange({ project, history }, label, recipe, clock.now(), maxHistory),
      );
    },
    undo: () => {
      withProject((project, history) => undoChange({ project, history }));
    },
    redo: () => {
      withProject((project, history) => redoChange({ project, history }));
    },
    jumpTo: (cursor) => {
      // A bad index is a caller bug, not corrupt history: throw instead of resetting the user's undo stack.
      const { entries } = store.getState().history;
      if (!Number.isInteger(cursor) || cursor < 0 || cursor > entries.length) {
        throw new RangeError(
          `History cursor ${String(cursor)} out of range 0..${String(entries.length)}`,
        );
      }
      withProject((project, history) => jumpToCursor({ project, history }, cursor));
    },
    upsertJob: (job) => {
      store.setState((s) => ({ jobs: { ...s.jobs, [job.id]: job } }));
    },
    removeJob: (id) => {
      store.setState((s) => ({
        jobs: Object.fromEntries(Object.entries(s.jobs).filter(([key]) => key !== id)),
      }));
    },
    setUi: (patch) => {
      store.setState((s) => ({ ui: { ...s.ui, ...patch } }));
    },
  };
}

/** App-wide instance. Tests build their own with `createDocStore` and a fake clock. */
export const docStore = createDocStore();
export const commit = docStore.commit;
