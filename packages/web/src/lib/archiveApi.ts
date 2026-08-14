import type {
  ArchiveExtractResponse,
  ArchiveFormat,
  ArchiveStatusResponse,
} from "@webos-tide/shared";

export class ArchiveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "include", ...init });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ArchiveApiError(body.error ?? `http_${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

export function archiveStatus(): Promise<ArchiveStatusResponse> {
  return jsonFetch("/api/archive/status");
}

export function createArchive(
  dirPath: string,
  sourceName: string,
  destName: string,
  format: ArchiveFormat,
): Promise<{ ok: boolean }> {
  return jsonFetch("/api/archive/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dirPath, sourceName, destName, format }),
  });
}

export function extractArchive(
  dirPath: string,
  archiveName: string,
): Promise<ArchiveExtractResponse> {
  return jsonFetch("/api/archive/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dirPath, archiveName }),
  });
}
