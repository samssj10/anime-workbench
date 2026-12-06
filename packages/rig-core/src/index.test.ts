import { describe, expect, it } from "vitest";
import { RIG_FORMAT_VERSION } from "./index";

describe("rig-core", () => {
  it("exposes the rig format version", () => {
    expect(RIG_FORMAT_VERSION).toBe(1);
  });
});
