import { sha256Hex } from "../lib/hash";
import { collectBlobHashes } from "./blobRefs";
import type { WorkbenchDb } from "./db";

/** Stores `blob` under the SHA-256 of its bytes and returns the hash. Idempotent: equal bytes dedupe. */
export async function putBlob(db: WorkbenchDb, blob: Blob): Promise<string> {
  const hash = await sha256Hex(await blob.arrayBuffer());
  await db.put("blobs", blob, hash);
  return hash;
}

export function getBlob(db: WorkbenchDb, hash: string): Promise<Blob | undefined> {
  return db.get("blobs", hash);
}

/**
 * Deletes blobs that no stored project, history or job refers to; returns how many were removed.
 *
 * History and jobs count as references: undoing past a texture swap must still find the old
 * texture after a reload.
 *
 * `live` is in-memory state not yet (or never) written to IndexedDB: the open project, its history
 * and jobs. Without it, blobs imported in the last debounce window look unreferenced and would be
 * deleted out from under the pending autosave. Callers must also `await autosave.flush()` first.
 *
 * Assumes a single tab. A second tab's unsaved blobs are invisible to this scan; guarding that
 * needs Web Locks and is out of scope (DECISIONS 009).
 */
export async function collectGarbage(
  db: WorkbenchDb,
  live: readonly unknown[] = [],
): Promise<number> {
  const tx = db.transaction(["projects", "history", "jobs", "blobs"], "readwrite");
  const referenced = new Set<string>();
  for (const value of live) collectBlobHashes(value, referenced);
  for (const store of ["projects", "history", "jobs"] as const) {
    for (const value of await tx.objectStore(store).getAll()) collectBlobHashes(value, referenced);
  }

  const blobs = tx.objectStore("blobs");
  let removed = 0;
  for (const hash of await blobs.getAllKeys()) {
    if (!referenced.has(hash)) {
      await blobs.delete(hash);
      removed++;
    }
  }
  await tx.done;
  return removed;
}
