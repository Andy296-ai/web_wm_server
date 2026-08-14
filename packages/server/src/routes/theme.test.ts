import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

type TestApp = Awaited<ReturnType<typeof buildTestApp>>["app"];

async function loginCookie(app: TestApp): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((res.headers["set-cookie"] as string) ?? "");
}

describe("GET /api/theme/caelestia-scheme", () => {
  it("404s with a clear message when there's no hyprland.conf at HYPR_SRC", async () => {
    const emptyDir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-test-hypr-"));
    const { app } = await buildTestApp({ HYPR_SRC: emptyDir });
    const cookie = await loginCookie(app);

    const res = await app.inject({
      method: "GET",
      url: "/api/theme/caelestia-scheme",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
    expect(JSON.parse(res.body).error).toMatch(/hyprland\.conf/);
    await app.close();
  });

  it("imports a real minimal dotfile tree and returns its accent as a webos.conf-parseable color", async () => {
    const hyprDir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-test-hypr-"));
    const { app } = await buildTestApp({ HYPR_SRC: hyprDir });
    writeFileSync(
      path.join(hyprDir, "hyprland.conf"),
      "$primary = a1b2c3\nmisc { accent_unused = true }\n",
    );
    // importCaelestia only maps misc:accent from a var literally named "primary" — matches
    // what scheme/current.conf calls it in a real Caelestia tree.
    const cookie = await loginCookie(app);

    const res = await app.inject({
      method: "GET",
      url: "/api/theme/caelestia-scheme",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { text: string; css: string; warnings: unknown[] };
    expect(body.text).toContain("accent = rgba(a1b2c3ff)");
    expect(body.css).toContain("--primary: #a1b2c3;");
    await app.close();
  });

  it("requires auth like every other route", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({ method: "GET", url: "/api/theme/caelestia-scheme" });
    expect(res.statusCode).toBe(401);
    await app.close();
  });
});
