import type { WeatherResponse } from "@webos-tide/shared";

export class WeatherApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function getWeather(location: string): Promise<WeatherResponse> {
  const res = await fetch(`/api/weather?location=${encodeURIComponent(location)}`, {
    credentials: "include",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new WeatherApiError(body.error ?? `http_${res.status}`, res.status);
  }
  return res.json() as Promise<WeatherResponse>;
}
