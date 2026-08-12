import { describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

describe("POST /api/auth/login", () => {
  it("rejects a missing/invalid body", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: {} });
    expect(res.statusCode).toBe(400);
  });

  it("rejects the wrong password", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { password: "wrong" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("sets an httpOnly session cookie on the right password", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { password: TEST_PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    const setCookie = res.headers["set-cookie"];
    expect(setCookie).toBeDefined();
    const raw = Array.isArray(setCookie) ? (setCookie[0] as string) : (setCookie as string);
    expect(raw).toContain("webos_session=");
    expect(raw.toLowerCase()).toContain("httponly");
    expect(raw.toLowerCase()).toContain("samesite=lax");
  });

  it("rate-limits repeated login attempts", async () => {
    const { app } = await buildTestApp();
    let lastStatus = 0;
    for (let i = 0; i < 6; i++) {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { password: "wrong" },
      });
      lastStatus = res.statusCode;
    }
    expect(lastStatus).toBe(429);
  });
});

describe("session-protected routes", () => {
  it("rejects requests without a session cookie", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({ method: "GET", url: "/api/config" });
    expect(res.statusCode).toBe(401);
  });

  it("accepts requests carrying the session cookie issued at login", async () => {
    const { app } = await buildTestApp();
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { password: TEST_PASSWORD },
    });
    const cookie = extractCookiePair((login.headers["set-cookie"] as string) ?? "");

    const res = await app.inject({ method: "GET", url: "/api/config", headers: { cookie } });
    expect(res.statusCode).toBe(200);
  });

  it("logout invalidates the session", async () => {
    const { app } = await buildTestApp();
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { password: TEST_PASSWORD },
    });
    const cookie = extractCookiePair((login.headers["set-cookie"] as string) ?? "");

    await app.inject({ method: "POST", url: "/api/auth/logout", headers: { cookie } });

    const res = await app.inject({ method: "GET", url: "/api/config", headers: { cookie } });
    expect(res.statusCode).toBe(401);
  });
});
