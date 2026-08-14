import http from "node:http";

export class DockerError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

interface RawResponse {
  statusCode: number;
  body: Buffer;
}

/** Docker's own default graceful-stop grace period is 10s (SIGTERM, then SIGKILL if the process
 * hasn't exited) — /containers/{id}/stop and /restart don't respond until that's over, so the
 * client-side timeout has to comfortably clear it or a slow-to-exit container would falsely
 * report "Docker недоступен" on every stop/restart. */
const REQUEST_TIMEOUT_MS = 15_000;

/** Docker's Engine API is plain HTTP over a Unix socket — `node:http`'s `socketPath` option
 * talks to it directly, no client library needed. Connection failures (socket missing, EACCES —
 * the calling user isn't in the `docker` group, daemon down) are folded into one 503 here, since
 * "Docker недоступен" is the only thing the UI needs to distinguish from a real API error. */
function request(socketPath: string, method: string, path: string): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, path, method, timeout: REQUEST_TIMEOUT_MS }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () =>
        resolve({ statusCode: res.statusCode ?? 0, body: Buffer.concat(chunks) }),
      );
    });
    req.on("error", () => reject(new DockerError("Docker недоступен", 503)));
    req.on("timeout", () => req.destroy(new DockerError("Docker недоступен (таймаут)", 503)));
    req.end();
  });
}

function apiErrorMessage(res: RawResponse): string | undefined {
  try {
    const parsed = JSON.parse(res.body.toString("utf8")) as { message?: string };
    return parsed.message;
  } catch {
    return undefined;
  }
}

export async function isDockerAvailable(socketPath: string): Promise<boolean> {
  try {
    const res = await request(socketPath, "GET", "/_ping");
    return res.statusCode === 200;
  } catch {
    return false;
  }
}

export interface ContainerSummary {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
}

interface RawContainer {
  Id: string;
  Names: string[];
  Image: string;
  State: string;
  Status: string;
}

export async function listContainers(socketPath: string): Promise<ContainerSummary[]> {
  const res = await request(socketPath, "GET", "/containers/json?all=true");
  if (res.statusCode !== 200) {
    throw new DockerError(apiErrorMessage(res) ?? "не удалось получить список контейнеров");
  }
  const raw = JSON.parse(res.body.toString("utf8")) as RawContainer[];
  return raw.map((c) => ({
    id: c.Id,
    name: (c.Names[0] ?? c.Id).replace(/^\//, ""),
    image: c.Image,
    state: c.State,
    status: c.Status,
  }));
}

export interface ImageSummary {
  id: string;
  tags: string[];
  sizeBytes: number;
}

interface RawImage {
  Id: string;
  RepoTags: string[] | null;
  Size: number;
}

export async function listImages(socketPath: string): Promise<ImageSummary[]> {
  const res = await request(socketPath, "GET", "/images/json");
  if (res.statusCode !== 200) {
    throw new DockerError(apiErrorMessage(res) ?? "не удалось получить список образов");
  }
  const raw = JSON.parse(res.body.toString("utf8")) as RawImage[];
  return raw.map((img) => ({ id: img.Id, tags: img.RepoTags ?? [], sizeBytes: img.Size }));
}

/** Docker container/image ids are hex (or `id:tag`-free hex digests) — this only guards against
 * a crafted id smuggling extra path segments/query params into the socket request. */
function assertSafeId(id: string): void {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new DockerError("некорректный id контейнера", 400);
}

async function lifecycleAction(
  socketPath: string,
  id: string,
  action: "start" | "stop" | "restart",
): Promise<void> {
  assertSafeId(id);
  const res = await request(socketPath, "POST", `/containers/${id}/${action}`);
  // 304 = already in the requested state (e.g. starting an already-running container) — not
  // an error from the user's point of view, Docker itself treats it as a successful no-op.
  if (res.statusCode !== 204 && res.statusCode !== 304) {
    const verbByAction = { start: "запустить", stop: "остановить", restart: "перезапустить" };
    throw new DockerError(
      apiErrorMessage(res) ?? `не удалось ${verbByAction[action]} контейнер`,
      res.statusCode === 404 ? 404 : 502,
    );
  }
}

export const startContainer = (socketPath: string, id: string): Promise<void> =>
  lifecycleAction(socketPath, id, "start");
export const stopContainer = (socketPath: string, id: string): Promise<void> =>
  lifecycleAction(socketPath, id, "stop");
export const restartContainer = (socketPath: string, id: string): Promise<void> =>
  lifecycleAction(socketPath, id, "restart");

/** Refuses a running container (no `force`) — removal here is meant for cleaning up stopped
 * containers, not as a shortcut around stopping one first. */
export async function removeContainer(socketPath: string, id: string): Promise<void> {
  assertSafeId(id);
  const res = await request(socketPath, "DELETE", `/containers/${id}`);
  if (res.statusCode !== 204 && res.statusCode !== 404) {
    throw new DockerError(apiErrorMessage(res) ?? "не удалось удалить контейнер", 502);
  }
}

/** Whether logs need de-multiplexing (see `demuxDockerLogStream`) depends on whether the
 * container was created with a TTY — has to be looked up per-container, it's not knowable from
 * the logs response itself. */
async function containerHasTty(socketPath: string, id: string): Promise<boolean> {
  const res = await request(socketPath, "GET", `/containers/${id}/json`);
  if (res.statusCode !== 200) {
    throw new DockerError(
      apiErrorMessage(res) ?? "контейнер не найден",
      res.statusCode === 404 ? 404 : 502,
    );
  }
  const raw = JSON.parse(res.body.toString("utf8")) as { Config?: { Tty?: boolean } };
  return Boolean(raw.Config?.Tty);
}

/**
 * Non-TTY containers' combined stdout/stderr log stream is framed, not raw text: each chunk is
 * an 8-byte header (`[streamType, 0, 0, 0, sizeBE32]`) followed by exactly `size` bytes of
 * payload — reading it as plain UTF-8 without stripping these headers litters the output with
 * binary garbage between lines. TTY containers get a single raw byte stream instead (no framing
 * at all), which is why `getContainerLogs` looks the container up first.
 */
export function demuxDockerLogStream(buf: Buffer): string {
  let out = "";
  let offset = 0;
  while (offset + 8 <= buf.length) {
    const size = buf.readUInt32BE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > buf.length) break; // truncated final frame — stop rather than throw
    out += buf.toString("utf8", start, end);
    offset = end;
  }
  return out;
}

export async function getContainerLogs(
  socketPath: string,
  id: string,
  tail = 200,
): Promise<string> {
  assertSafeId(id);
  const tty = await containerHasTty(socketPath, id);
  const res = await request(
    socketPath,
    "GET",
    `/containers/${id}/logs?stdout=1&stderr=1&tail=${tail}&timestamps=0`,
  );
  if (res.statusCode !== 200) {
    throw new DockerError(
      apiErrorMessage(res) ?? "не удалось получить логи",
      res.statusCode === 404 ? 404 : 502,
    );
  }
  return tty ? res.body.toString("utf8") : demuxDockerLogStream(res.body);
}
