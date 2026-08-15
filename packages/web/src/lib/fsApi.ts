import type { FsListResponse, FsSearchResponse } from "@webos-tide/shared";

export class FsApiError extends Error {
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
    throw new FsApiError(body.error ?? `http_${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

export function listDir(relPath: string): Promise<FsListResponse> {
  return jsonFetch(`/api/fs/list?path=${encodeURIComponent(relPath)}`);
}

export async function readFileText(relPath: string): Promise<string> {
  const res = await jsonFetch<{ text: string }>(`/api/fs/read?path=${encodeURIComponent(relPath)}`);
  return res.text;
}

export async function writeFileText(relPath: string, text: string): Promise<void> {
  await jsonFetch(`/api/fs/write`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: relPath, text }),
  });
}

export async function makeDir(relPath: string): Promise<void> {
  await jsonFetch(`/api/fs/mkdir`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: relPath }),
  });
}

export async function renamePath(from: string, to: string): Promise<void> {
  await jsonFetch(`/api/fs/rename`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, to }),
  });
}

export async function deletePath(relPath: string): Promise<void> {
  await jsonFetch(`/api/fs/delete?path=${encodeURIComponent(relPath)}`, { method: "DELETE" });
}

export async function uploadFile(relPath: string, file: File): Promise<void> {
  await jsonFetch(`/api/fs/upload?path=${encodeURIComponent(relPath)}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
}

export function searchFiles(query: string): Promise<FsSearchResponse> {
  return jsonFetch(`/api/fs/search?q=${encodeURIComponent(query)}`);
}

export function downloadUrl(relPath: string): string {
  return `/api/fs/download?path=${encodeURIComponent(relPath)}`;
}

/** Src for <audio>/<video>/<img> — encodes each path segment but keeps "/" as structure. */
export function mediaUrl(relPath: string): string {
  return `/api/media/${relPath.split("/").filter(Boolean).map(encodeURIComponent).join("/")}`;
}

/** HLS fallback playlist for a file the browser's native <audio>/<video> failed to play
 * directly — only resolves if the server was started with TRANSCODE=1. */
export function transcodePlaylistUrl(relPath: string): string {
  return `/api/transcode/playlist.m3u8?path=${encodeURIComponent(relPath)}`;
}
