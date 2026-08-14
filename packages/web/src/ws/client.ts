import {
  ServerWsMessageSchema,
  type ClientWsMessage,
  type ServerWsMessage,
} from "@webos-tide/shared";

export type WsStatus = "connecting" | "open" | "closed";
type DataListener = (msg: ServerWsMessage) => void;
type StatusListener = (status: WsStatus) => void;

export interface WsClient {
  send(msg: ClientWsMessage): void;
  /** Routes incoming pty:data/pty:exit messages for session `id` to `listener`. */
  subscribe(id: string, listener: DataListener): () => void;
  /** Every incoming message, regardless of id — for message families with no per-session id to
   * key on (there's one system to monitor, not one per subscriber), unlike PTY sessions. */
  onMessage(listener: DataListener): () => void;
  onStatusChange(listener: StatusListener): () => void;
  getStatus(): WsStatus;
}

const INITIAL_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 8000;

export interface CreateWsClientOptions {
  WebSocketImpl?: typeof WebSocket;
}

/** One shared WebSocket multiplexing every PTY session (disambiguated by `id`), reconnecting
 * with backoff on drop. Reconnect itself doesn't resume sessions — callers see the "open"
 * status transition (fired again on every reconnect) and are expected to re-`pty:attach`. */
export function createWsClient(url: string, options: CreateWsClientOptions = {}): WsClient {
  const WebSocketImpl = options.WebSocketImpl ?? WebSocket;
  const idListeners = new Map<string, Set<DataListener>>();
  const messageListeners = new Set<DataListener>();
  const statusListeners = new Set<StatusListener>();
  let status: WsStatus = "connecting";
  let socket: WebSocket | null = null;
  let backoff = INITIAL_BACKOFF_MS;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  function setStatus(next: WsStatus): void {
    if (status === next) return;
    status = next;
    statusListeners.forEach((l) => l(next));
  }

  function scheduleReconnect(): void {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, backoff);
    backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
  }

  function connect(): void {
    setStatus("connecting");
    const ws = new WebSocketImpl(url);
    socket = ws;

    ws.addEventListener("open", () => {
      backoff = INITIAL_BACKOFF_MS;
      setStatus("open");
    });
    ws.addEventListener("message", (event) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const result = ServerWsMessageSchema.safeParse(parsed);
      if (!result.success) return;
      if ("id" in result.data) idListeners.get(result.data.id)?.forEach((l) => l(result.data));
      messageListeners.forEach((l) => l(result.data));
    });
    ws.addEventListener("close", () => {
      if (socket === ws) socket = null;
      setStatus("closed");
      scheduleReconnect();
    });
    ws.addEventListener("error", () => {
      ws.close();
    });
  }

  connect();

  return {
    send(msg) {
      if (socket && socket.readyState === WebSocketImpl.OPEN) {
        socket.send(JSON.stringify(msg));
      }
    },
    subscribe(id, listener) {
      let set = idListeners.get(id);
      if (!set) {
        set = new Set();
        idListeners.set(id, set);
      }
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0) idListeners.delete(id);
      };
    },
    onMessage(listener) {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },
    onStatusChange(listener) {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    getStatus: () => status,
  };
}

function defaultWsUrl(): string {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}/ws`;
}

/** Lazily-created singleton — the whole app shares one WS connection. */
let singleton: WsClient | null = null;
export function getWsClient(): WsClient {
  singleton ??= createWsClient(defaultWsUrl());
  return singleton;
}
