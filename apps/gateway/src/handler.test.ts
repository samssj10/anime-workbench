import { describe, expect, it } from "vitest";
import { handleRequest } from "./handler";

const call = (path: string, method = "GET") =>
  handleRequest(new Request(`https://gateway.test${path}`, { method }));

describe("gateway handler", () => {
  it("reports health", async () => {
    const res = call("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("rejects non-GET on /health", () => {
    expect(call("/health", "POST").status).toBe(405);
  });

  it("returns a JSON 404 for unknown routes", async () => {
    const res = call("/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});
