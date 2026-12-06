import { describe, expect, it } from "vitest";
import { SUPPORTED_RIG_VERSION } from "./index";

describe("player", () => {
  it("targets the rig-core format version", () => {
    expect(SUPPORTED_RIG_VERSION).toBe(1);
  });
});
