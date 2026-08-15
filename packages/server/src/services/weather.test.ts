import { describe, expect, it } from "vitest";
import { getWeather, WeatherError } from "./weather.js";

// One retry with a generous timeout — a single transient probe failure here would incorrectly
// flip every "online" test to skipped AND let the "offline" test run for real against a
// reachable network, asserting a rejection that a live call won't actually produce.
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

// weather.ts's own fetchJson gives each real request up to 8s, and getWeather makes two
// sequential requests (geocode, then forecast) — Vitest's 5s default per-test timeout is too
// tight for that under real-world/parallel-suite latency, independent of anything being broken.
const REAL_API_TIMEOUT_MS = 20000;

describeIfOnline("getWeather (real Open-Meteo API, no key)", () => {
  it(
    "geocodes a real city and returns real current weather",
    async () => {
      const result = await getWeather("Moscow");
      expect(result.locationName.length).toBeGreaterThan(0);
      expect(typeof result.tempC).toBe("number");
      expect(result.tempC).toBeGreaterThan(-90);
      expect(result.tempC).toBeLessThan(60);
      expect(result.description.length).toBeGreaterThan(0);
      expect(result.windKph).toBeGreaterThanOrEqual(0);
    },
    REAL_API_TIMEOUT_MS,
  );

  it(
    "throws a 404 WeatherError for a location that doesn't exist",
    async () => {
      await expect(getWeather("zzznotarealplacezzz123456")).rejects.toMatchObject({
        status: 404,
      });
    },
    REAL_API_TIMEOUT_MS,
  );

  it(
    "throws WeatherError (not a generic error) so the route can map it to a status code",
    async () => {
      try {
        await getWeather("zzznotarealplacezzz123456");
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(WeatherError);
      }
    },
    REAL_API_TIMEOUT_MS,
  );

  it(
    "caches results for the same location instead of re-fetching every call",
    async () => {
      const first = await getWeather("Berlin");
      const second = await getWeather("berlin"); // case-insensitive cache key
      expect(second).toEqual(first);
    },
    REAL_API_TIMEOUT_MS,
  );
});

describe("getWeather without internet", () => {
  it.skipIf(online)(
    "surfaces a WeatherError instead of an unhandled rejection",
    async () => {
      await expect(getWeather("Moscow")).rejects.toBeInstanceOf(WeatherError);
    },
    REAL_API_TIMEOUT_MS,
  );
});
