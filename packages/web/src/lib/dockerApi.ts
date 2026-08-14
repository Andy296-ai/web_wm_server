import type {
  DockerContainersResponse,
  DockerImagesResponse,
  DockerLogsResponse,
  DockerStatusResponse,
} from "@webos-tide/shared";

export class DockerApiError extends Error {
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
    throw new DockerApiError(body.error ?? `http_${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

export function dockerStatus(): Promise<DockerStatusResponse> {
  return jsonFetch("/api/docker/status");
}

export function listContainers(): Promise<DockerContainersResponse> {
  return jsonFetch("/api/docker/containers");
}

export function listImages(): Promise<DockerImagesResponse> {
  return jsonFetch("/api/docker/images");
}

export function containerLogs(id: string, tail = 200): Promise<DockerLogsResponse> {
  return jsonFetch(`/api/docker/containers/${encodeURIComponent(id)}/logs?tail=${tail}`);
}

function lifecycleAction(id: string, action: "start" | "stop" | "restart"): Promise<void> {
  return jsonFetch(`/api/docker/containers/${encodeURIComponent(id)}/${action}`, {
    method: "POST",
  });
}

export const startContainer = (id: string): Promise<void> => lifecycleAction(id, "start");
export const stopContainer = (id: string): Promise<void> => lifecycleAction(id, "stop");
export const restartContainer = (id: string): Promise<void> => lifecycleAction(id, "restart");

export async function removeContainer(id: string): Promise<void> {
  await jsonFetch(`/api/docker/containers/${encodeURIComponent(id)}`, { method: "DELETE" });
}
