import { describe, expect, it } from "vitest";
import { buildTestApp } from "./test/helpers.js";

describe("GET /api/health", () => {
  it("returns ok without requiring auth", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true });
  });
});
