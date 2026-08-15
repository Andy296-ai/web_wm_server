import type { WeatherResponse } from "@webos-tide/shared";

export class WeatherError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

interface GeocodeResult {
  name: string;
  latitude: number;
  longitude: number;
}

interface GeocodeApiResponse {
  results?: GeocodeResult[];
}

interface ForecastApiResponse {
  current?: {
    temperature_2m: number;
    weather_code: number;
    wind_speed_10m: number;
  };
}

/** WMO weather interpretation codes (the set Open-Meteo returns) — a small, stable, publicly
 * documented table, safe to hardcode rather than fetch. Unknown codes fall back to a generic
 * label rather than throwing, since Open-Meteo could add new codes. */
const WMO_DESCRIPTIONS: Record<number, string> = {
  0: "ясно",
  1: "преимущественно ясно",
  2: "переменная облачность",
  3: "пасмурно",
  45: "туман",
  48: "изморозь",
  51: "лёгкая морось",
  53: "морось",
  55: "сильная морось",
  56: "ледяная морось",
  57: "сильная ледяная морось",
  61: "небольшой дождь",
  63: "дождь",
  65: "сильный дождь",
  66: "ледяной дождь",
  67: "сильный ледяной дождь",
  71: "небольшой снег",
  73: "снег",
  75: "сильный снег",
  77: "снежная крупа",
  80: "небольшой ливень",
  81: "ливень",
  82: "сильный ливень",
  85: "небольшой снегопад",
  86: "сильный снегопад",
  95: "гроза",
  96: "гроза с градом",
  99: "сильная гроза с градом",
};

function describeWeatherCode(code: number): string {
  return WMO_DESCRIPTIONS[code] ?? `погодный код ${code}`;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; result: WeatherResponse }>();

async function fetchJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  } catch {
    throw new WeatherError("не удалось связаться со службой погоды");
  }
  if (!res.ok) throw new WeatherError("служба погоды вернула ошибку");
  return res.json() as Promise<T>;
}

async function geocode(location: string): Promise<GeocodeResult> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location)}&count=1&language=ru`;
  const body = await fetchJson<GeocodeApiResponse>(url);
  const first = body.results?.[0];
  if (!first) throw new WeatherError(`место «${location}» не найдено`, 404);
  return first;
}

/** `location` is a free-text place name (geocoded via Open-Meteo, no API key needed for either
 * step) — cached per-location for 10 minutes so the desktop widget's periodic refresh (and
 * multiple concurrent sessions) don't hammer a third-party API for the same, rarely-changing
 * answer. See docs/decisions.md. */
export async function getWeather(location: string): Promise<WeatherResponse> {
  const key = location.trim().toLowerCase();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.result;

  const place = await geocode(location);
  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
    `&current=temperature_2m,weather_code,wind_speed_10m`;
  const forecast = await fetchJson<ForecastApiResponse>(forecastUrl);
  if (!forecast.current) throw new WeatherError("служба погоды не вернула текущие данные");

  const result: WeatherResponse = {
    locationName: place.name,
    tempC: forecast.current.temperature_2m,
    weatherCode: forecast.current.weather_code,
    description: describeWeatherCode(forecast.current.weather_code),
    windKph: forecast.current.wind_speed_10m,
  };
  cache.set(key, { at: Date.now(), result });
  return result;
}
