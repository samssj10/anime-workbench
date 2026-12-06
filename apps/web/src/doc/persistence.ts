import { z } from "zod";
import { wallClock, type Clock } from "../lib/clock";
import { collectGarbage } from "./blobStore";
import type { WorkbenchDb } from "./db";
import { emptyHistory, jumpToCursor, type History } from "./history";
import { parseJob, parseProject, type ParseResult } from "./schema";
import type { GenerationJob, Id, Project } from "./types";

export interface Snapshot {
  project: Project;
  history: History;
  jobs: Readonly<Record<Id, GenerationJob>>;
}

export interface LoadedProject extends Snapshot {
  /** Set when stored history was unreadable and was dropped; the project itself is intact. */
  warnings: string[];
}

export interface ProjectSummary {
  id: Id;
  name: string;
  savedAt: number;
}

const patchSchema = z.object({
  op: z.enum(["add", "remove", "replace"]),
  path: z.array(z.union([z.string(), z.number()])),
  value: z.unknown().optional(),
});

const historySchema = z
  .object({
    version: z.literal(1),
    cursor: z.number().int().nonnegative(),
    entries: z.array(
      z.object({
        label: z.string(),
        at: z.number(),
        patches: z.array(patchSchema),
        inversePatches: z.array(patchSchema),
      }),
    ),
  })
  .refine((h) => h.cursor <= h.entries.length, { error: "history cursor beyond entries" });

/**
 * Writes document, history and jobs in one transaction so a crash can never leave a history
 * that doesn't belong to the stored document (which would corrupt the next undo).
 */
export async function saveProject(
  db: WorkbenchDb,
  snapshot: Snapshot,
  clock: Clock = wallClock,
  { writeHistory = true }: { writeHistory?: boolean } = {},
): Promise<void> {
  const { project, history, jobs } = snapshot;
  const tx = db.transaction(["projects", "history", "jobs"], "readwrite");
  await Promise.all([
    tx.objectStore("projects").put({ project, savedAt: clock.now() }, project.id),
    // Job progress ticks fire often; re-serialising up to 200 history entries for each is waste.
    writeHistory
      ? tx
          .objectStore("history")
          .put({ version: 1, cursor: history.cursor, entries: history.entries }, project.id)
      : Promise.resolve(),
    tx.objectStore("jobs").put({ ...jobs }, project.id),
    tx.done,
  ]);
}

/**
 * Reads and validates one project. A corrupt document is an error; corrupt history or jobs are
 * dropped with a warning, because losing undo is much better than losing the character.
 */
export async function loadProject(db: WorkbenchDb, id: Id): Promise<ParseResult<LoadedProject>> {
  const tx = db.transaction(["projects", "history", "jobs"], "readonly");
  const [record, rawHistory, rawJobs] = await Promise.all([
    tx.objectStore("projects").get(id),
    tx.objectStore("history").get(id),
    tx.objectStore("jobs").get(id),
    tx.done,
  ]);

  if (!record) return { ok: false, error: `Project ${id} was not found` };
  const project = parseProject(record.project);
  if (!project.ok) return { ok: false, error: `Project file is damaged: ${project.error}` };

  const warnings: string[] = [];

  let history: History = emptyHistory;
  if (rawHistory !== undefined) {
    const parsed = historySchema.safeParse(rawHistory);
    const candidate: History | null = parsed.success
      ? { entries: parsed.data.entries, cursor: parsed.data.cursor }
      : null;
    // Shape-valid patches can still be inapplicable; prove the history replays before trusting it.
    if (candidate && historyReplays(project.value, candidate)) history = candidate;
    else warnings.push("Undo history could not be restored and was reset.");
  }

  const jobs: Record<Id, GenerationJob> = {};
  for (const [jobId, rawJob] of Object.entries(rawJobs ?? {})) {
    const job = parseJob(rawJob);
    if (job.ok) jobs[jobId] = interruptIfInFlight(job.value);
    else warnings.push(`Generation job ${jobId} could not be restored and was dropped.`);
  }

  return { ok: true, value: { project: project.value, history, jobs, warnings } };
}

/**
 * Loads a project, then reclaims unreferenced blobs. Flush autosave first and pass the currently
 * open project as `live` when switching projects; see `collectGarbage` for why.
 */
export async function openProject(
  db: WorkbenchDb,
  id: Id,
  live: readonly unknown[] = [],
): Promise<ParseResult<LoadedProject>> {
  const loaded = await loadProject(db, id);
  if (loaded.ok) await collectGarbage(db, live);
  return loaded;
}

/** Most recently saved first. Documents hold BlobRefs, not pixels, so reading them all is cheap. */
export async function listProjects(db: WorkbenchDb): Promise<ProjectSummary[]> {
  const summaries: ProjectSummary[] = [];
  // One cursor in one transaction, so keys and values can never misalign under concurrent writes.
  let cursor = await db.transaction("projects").store.openCursor();
  while (cursor) {
    // Unvalidated on purpose: a damaged project should still be listed so it can be deleted.
    const name = z.object({ name: z.string() }).safeParse(cursor.value.project);
    summaries.push({
      id: cursor.key,
      name: name.success ? name.data.name : "Untitled",
      savedAt: cursor.value.savedAt,
    });
    cursor = await cursor.continue();
  }
  return summaries.sort((a, b) => b.savedAt - a.savedAt);
}

/** Removes the project and its history/jobs, then frees blobs nothing else uses. */
export async function deleteProject(db: WorkbenchDb, id: Id): Promise<void> {
  const tx = db.transaction(["projects", "history", "jobs"], "readwrite");
  await Promise.all([
    tx.objectStore("projects").delete(id),
    tx.objectStore("history").delete(id),
    tx.objectStore("jobs").delete(id),
    tx.done,
  ]);
  await collectGarbage(db);
}

/**
 * Dry-runs the stored history: undo to the oldest entry, redo to the newest, then back to the
 * saved cursor, requiring every endpoint to be a valid project. Run on load so a corrupt but
 * well-shaped history is discarded up front instead of throwing from the first Ctrl+Z.
 */
function historyReplays(project: Project, history: History): boolean {
  try {
    const start = jumpToCursor({ project, history }, 0);
    const end = jumpToCursor(start, history.entries.length);
    const back = jumpToCursor(end, history.cursor);
    return [start, end, back].every((s) => parseProject(s.project).ok);
  } catch {
    return false;
  }
}

/** No runner survives a reload, so in-flight jobs would otherwise look "running" forever. */
function interruptIfInFlight(job: GenerationJob): GenerationJob {
  return job.state === "queued" || job.state === "uploading" || job.state === "running"
    ? { ...job, state: "failed", reason: "Interrupted by a reload" }
    : job;
}
