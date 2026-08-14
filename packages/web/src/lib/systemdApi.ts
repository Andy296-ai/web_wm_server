import type { SystemdStatusResponse, SystemdUnitsResponse } from "@webos-tide/shared";

export class SystemdApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function jsonFetch<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new SystemdApiError(body.error ?? `http_${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

export function systemdUnits(): Promise<SystemdUnitsResponse> {
  return jsonFetch("/api/systemd/units");
}

export function systemdStatus(unit: string): Promise<SystemdStatusResponse> {
  return jsonFetch(`/api/systemd/status?unit=${encodeURIComponent(unit)}`);
}
