import type {
  GitDiffResponse,
  GitLogResponse,
  GitPushResponse,
  GitStatusResponse,
} from "@webos-tide/shared";

export class GitApiError extends Error {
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
    throw new GitApiError(body.error ?? `http_${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

function postJson<T>(url: string, payload: unknown): Promise<T> {
  return jsonFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function gitStatus(path: string): Promise<GitStatusResponse> {
  return jsonFetch(`/api/git/status?path=${encodeURIComponent(path)}`);
}

export function gitDiff(path: string, file?: string, staged?: boolean): Promise<GitDiffResponse> {
  const params = new URLSearchParams({ path });
  if (file) params.set("file", file);
  if (staged) params.set("staged", "1");
  return jsonFetch(`/api/git/diff?${params.toString()}`);
}

export function gitStage(path: string, file: string): Promise<{ ok: boolean }> {
  return postJson("/api/git/stage", { path, file });
}

export function gitUnstage(path: string, file: string): Promise<{ ok: boolean }> {
  return postJson("/api/git/unstage", { path, file });
}

export function gitCommit(path: string, message: string): Promise<{ ok: boolean }> {
  return postJson("/api/git/commit", { path, message });
}

export function gitLog(path: string): Promise<GitLogResponse> {
  return jsonFetch(`/api/git/log?path=${encodeURIComponent(path)}`);
}

export function gitPush(path: string): Promise<GitPushResponse> {
  return postJson("/api/git/push", { path });
}
