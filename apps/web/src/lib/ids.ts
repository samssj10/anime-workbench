import { nanoid } from "nanoid";
import type { Id } from "@workbench/rig-core";

/** A generator is injectable so tests get stable ids. */
export type IdGenerator = () => Id;

export const newId: IdGenerator = () => nanoid(12);

/** Deterministic ids `prefix-1`, `prefix-2`, ... for tests. */
export function createSequentialIds(prefix = "id"): IdGenerator {
  let n = 0;
  return () => `${prefix}-${String(++n)}`;
}
