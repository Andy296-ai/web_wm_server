import { describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

// One retry with a generous timeout — see services/weather.test.ts for why a strict single-shot
// probe is flaky enough to skip real tests that would otherwise pass.
async function internetAvailable(): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch("https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0", {
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) return true;
    } catch {
      // fall through to retry
    }
  }
  return false;
}

const online = await internetAvailable();
const describeIfOnline = online ? describe : describe.skip;

async function loginCookie(app: Awaited<ReturnType<typeof buildTestApp>>["app"]): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((res.headers["set-cookie"] as string) ?? "");
}

describe("/api/weather — auth", () => {
  it("requires a session", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({ method: "GET", url: "/api/weather?location=Moscow" });
    expect(res.statusCode).toBe(401);
    await app.close();
  });
});

describe("/api/weather — validation", () => {
  it("400s on a missing location", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({ method: "GET", url: "/api/weather", headers: { cookie } });
    expect(res.statusCode).toBe(400);
    await app.close();
  });
});

// weather.ts's own fetchJson gives each real request up to 8s — Vitest's 5s default per-test
// timeout is too tight under real-world/parallel-suite latency (see services/weather.test.ts).
const REAL_API_TIMEOUT_MS = 20000;

describeIfOnline("/api/weather — real Open-Meteo lookup", () => {
  it(
    "returns real current weather for a real city",
    async () => {
      const { app } = await buildTestApp();
      const cookie = await loginCookie(app);
      const res = await app.inject({
        method: "GET",
        url: "/api/weather?location=" + encodeURIComponent("Berlin"),
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { locationName: string; tempC: number; description: string };
      expect(body.locationName.length).toBeGreaterThan(0);
      expect(typeof body.tempC).toBe("number");
      expect(body.description.length).toBeGreaterThan(0);
      await app.close();
    },
    REAL_API_TIMEOUT_MS,
  );

  it(
    "404s for a location that doesn't exist",
    async () => {
      const { app } = await buildTestApp();
      const cookie = await loginCookie(app);
      const res = await app.inject({
        method: "GET",
        url: "/api/weather?location=" + encodeURIComponent("zzznotarealplacezzz123456"),
        headers: { cookie },
      });
      expect(res.statusCode).toBe(404);
      await app.close();
    },
    REAL_API_TIMEOUT_MS,
  );
});
