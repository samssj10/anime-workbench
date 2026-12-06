const HASH = /^[0-9a-f]{64}$/;

/**
 * Adds every SHA-256-shaped string found anywhere inside `value` to `into`.
 *
 * It deliberately matches bare hash strings rather than whole BlobRef objects. Immer emits
 * fine-grained patches, so a recipe like `texture.hash = h` leaves an inverse patch whose value is
 * just the old hash string; looking only for complete BlobRefs would let GC delete a blob that an
 * undo step still needs. Over-retaining (a hash-looking string that is not a blob) is harmless;
 * under-retaining loses data.
 */
export function collectBlobHashes(
  value: unknown,
  into: Set<string> = new Set<string>(),
): Set<string> {
  if (typeof value === "string") {
    if (HASH.test(value)) into.add(value);
  } else if (typeof value === "object" && value !== null) {
    for (const child of Array.isArray(value) ? value : Object.values(value)) {
      collectBlobHashes(child, into);
    }
  }
  return into;
}
