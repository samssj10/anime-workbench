// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createFakeClock } from "./clock";
import { sha256Hex } from "./hash";
import { createSequentialIds } from "./ids";
import { createRng } from "./rng";

describe("rng", () => {
  it("is reproducible for a seed and differs across seeds", () => {
    const draw = (seed: number): number[] => {
      const rng = createRng(seed);
      return Array.from({ length: 5 }, () => rng.next());
    };
    expect(draw(1)).toEqual(draw(1));
    expect(draw(1)).not.toEqual(draw(2));
  });

  it("stays in range", () => {
    const rng = createRng(3);
    for (let i = 0; i < 1000; i++) {
      const f = rng.next();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const n = rng.int(-2, 2);
      expect(Number.isInteger(n) && n >= -2 && n <= 2).toBe(true);
    }
  });

  it("forks independent streams without disturbing the parent's determinism", () => {
    const a = createRng(5);
    const b = createRng(5);
    a.fork().next();
    b.fork().next();
    expect(a.next()).toBe(b.next());
  });
});

describe("hash", () => {
  it("matches the known SHA-256 vectors", async () => {
    expect(await sha256Hex(new Uint8Array())).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("clock and ids", () => {
  it("advances a fake clock only when told", () => {
    const clock = createFakeClock(10);
    expect(clock.now()).toBe(10);
    clock.advance(5);
    expect(clock.now()).toBe(15);
  });

  it("generates sequential test ids", () => {
    const ids = createSequentialIds("p");
    expect([ids(), ids()]).toEqual(["p-1", "p-2"]);
  });
});
