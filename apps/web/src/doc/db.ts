import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Id } from "./types";

/** `project` and `jobs` are `unknown` at rest: everything read back is validated with zod first. */
export interface WorkbenchSchema extends DBSchema {
  projects: { key: Id; value: { project: unknown; savedAt: number } };
  history: { key: Id; value: unknown };
  jobs: { key: Id; value: Record<Id, unknown> };
  /** Immutable image bytes keyed by SHA-256. */
  blobs: { key: string; value: Blob };
}

export type WorkbenchDb = IDBPDatabase<WorkbenchSchema>;

export const DB_VERSION = 1;

export function openWorkbenchDb(name = "anime-workbench"): Promise<WorkbenchDb> {
  return openDB<WorkbenchSchema>(name, DB_VERSION, {
    upgrade(db) {
      db.createObjectStore("projects");
      db.createObjectStore("history");
      db.createObjectStore("jobs");
      db.createObjectStore("blobs");
    },
  });
}
