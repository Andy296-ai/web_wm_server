import { readFile } from "node:fs/promises";
import { DEFAULT_CONF } from "@webos-tide/shared";
import { describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

async function loginCookie(app: Awaited<ReturnType<typeof buildTestApp>>["app"]): Promise<string> {
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((login.headers["set-cookie"] as string) ?? "");
}

describe("GET /api/config", () => {
  it("bootstraps and returns DEFAULT_CONF when no file exists yet", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({ method: "GET", url: "/api/config", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ text: DEFAULT_CONF });
  });
});

describe("PUT /api/config", () => {
  it("validates via the shared parser and writes the file on success", async () => {
    const { app, confPath } = await buildTestApp();
    const cookie = await loginCookie(app);
    const text = `general {\n    layout = master\n}\n`;

    const res = await app.inject({
      method: "PUT",
      url: "/api/config",
      headers: { cookie },
      payload: { text },
    });
    expect(res.statusCode).toBe(200);

    const onDisk = await readFile(confPath, "utf8");
    expect(onDisk).toBe(text);

    const get = await app.inject({ method: "GET", url: "/api/config", headers: { cookie } });
    expect(get.json()).toEqual({ text });
  });

  it("returns 400 with a line-numbered error list and does not write the file on invalid conf", async () => {
    const { app, confPath } = await buildTestApp();
    const cookie = await loginCookie(app);

    const before = await readFile(confPath, "utf8");

    const res = await app.inject({
      method: "PUT",
      url: "/api/config",
      headers: { cookie },
      payload: { text: "general {\n    layout\n" },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json() as { errors: Array<{ line: number }> };
    expect(body.errors.length).toBeGreaterThan(0);
    expect(body.errors[0]).toHaveProperty("line");

    const after = await readFile(confPath, "utf8");
    expect(after).toBe(before);
  });

  it("requires a session", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({
      method: "PUT",
      url: "/api/config",
      payload: { text: "general {\n}\n" },
    });
    expect(res.statusCode).toBe(401);
  });
});
