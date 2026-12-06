import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(new URL(name, import.meta.url));

// Part ids the rig tutorial in SPEC §2 expects; the SVG keeps each as a separable group.
const REQUIRED_PARTS = [
  "back_hair",
  "body",
  "head",
  "face",
  "eye_l",
  "eye_r",
  "brow_l",
  "brow_r",
  "mouth",
  "front_hair",
];

describe("placeholder character", () => {
  it("has a separable SVG group for every rig part", () => {
    const svg = read("placeholder.svg").toString("utf8");
    for (const id of REQUIRED_PARTS) {
      expect(svg, id).toContain(`id="${id}"`);
    }
  });

  it("is rasterised to a 1024x1024 PNG", () => {
    const png = read("placeholder.png");
    expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
    // IHDR width/height are big-endian u32 at bytes 16 and 20.
    expect(png.readUInt32BE(16)).toBe(1024);
    expect(png.readUInt32BE(20)).toBe(1024);
    // Colour type 6 = RGBA, so the background is transparent; a blank render would compress to almost nothing.
    expect(png[25]).toBe(6);
    expect(png.length).toBeGreaterThan(20_000);
  });
});
