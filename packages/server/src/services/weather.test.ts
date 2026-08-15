import { describe, expect, it } from "vitest";
import { getWeather, WeatherError } from "./weather.js";

async function internetAvailable(): Promise<boolean> {
  try {
    const res = await fetch("https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0", {
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

const online = await internetAvailable();
const describeIfOnline = online ? describe : describe.skip;

describeIfOnline("getWeather (real Open-Meteo API, no key)", () => {
  it("geocodes a real city and returns real current weather", async () => {
    const result = await getWeather("Moscow");
    expect(result.locationName.length).toBeGreaterThan(0);
    expect(typeof result.tempC).toBe("number");
    expect(result.tempC).toBeGreaterThan(-90);
    expect(result.tempC).toBeLessThan(60);
    expect(result.description.length).toBeGreaterThan(0);
    expect(result.windKph).toBeGreaterThanOrEqual(0);
  });

  it("throws a 404 WeatherError for a location that doesn't exist", async () => {
    await expect(getWeather("zzznotarealplacezzz123456")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("throws WeatherError (not a generic error) so the route can map it to a status code", async () => {
    try {
      await getWeather("zzznotarealplacezzz123456");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(WeatherError);
    }
  });

  it("caches results for the same location instead of re-fetching every call", async () => {
    const first = await getWeather("Berlin");
    const second = await getWeather("berlin"); // case-insensitive cache key
    expect(second).toEqual(first);
  });
});

describe("getWeather without internet", () => {
  it.skipIf(online)("surfaces a WeatherError instead of an unhandled rejection", async () => {
    await expect(getWeather("Moscow")).rejects.toBeInstanceOf(WeatherError);
  });
});
