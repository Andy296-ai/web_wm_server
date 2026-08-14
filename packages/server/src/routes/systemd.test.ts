import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

function systemdAvailable(): boolean {
  try {
    execFileSync("systemctl", ["--version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

const describeIfSystemd = systemdAvailable() ? describe : describe.skip;

async function loginCookie(app: Awaited<ReturnType<typeof buildTestApp>>["app"]): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((res.headers["set-cookie"] as string) ?? "");
}

describe("/api/systemd — auth", () => {
  it("requires a session", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({ method: "GET", url: "/api/systemd/units" });
    expect(res.statusCode).toBe(401);
    await app.close();
  });
});

describeIfSystemd("/api/systemd/units", () => {
  it("lists real units on this machine", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({ method: "GET", url: "/api/systemd/units", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { units: Array<{ unit: string }> };
    expect(body.units.some((u) => u.unit === "systemd-journald.service")).toBe(true);
    await app.close();
  });
});

describeIfSystemd("/api/systemd/status", () => {
  it("returns real status text for a real unit", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/systemd/status?unit=systemd-journald.service",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { text: string }).text).toContain("Active:");
    await app.close();
  });

  it("rejects a missing unit query param", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/systemd/status",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });
});
