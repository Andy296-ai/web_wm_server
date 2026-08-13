import type { ServerWsMessage } from "@webos-tide/shared";
import { spawn as spawnPty, type IPty } from "node-pty";
import os from "node:os";

/** Minimal subset of the `ws` WebSocket interface this module needs — kept narrow so tests can
 * pass a fake socket without spinning up a real WS connection. */
export interface OutgoingSocket {
  readyState: number;
  send(data: string): void;
}

const WS_OPEN_READY_STATE = 1;
const DEFAULT_BACKLOG_MAX_BYTES = 200_000;
const DEFAULT_IDLE_REAP_MS = 5 * 60 * 1000;

interface Session {
  id: string;
  pty: IPty;
  socket: OutgoingSocket | null;
  backlog: string[];
  backlogBytes: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

export interface PtyManagerOptions {
  /** Shell command to spawn — resolve WEBSOS_SHELL via resolveShell() before passing this in. */
  shell: string;
  cwd?: string;
  backlogMaxBytes?: number;
  idleReapMs?: number;
}

export interface PtyManager {
  spawn(id: string, cols: number, rows: number, socket: OutgoingSocket, cwd?: string): void;
  /** Re-attaches an existing session to `socket`, replaying buffered output. Returns false if
   * `id` doesn't refer to a live session. */
  attach(id: string, cols: number, rows: number, socket: OutgoingSocket): boolean;
  write(id: string, data: string): void;
  resize(id: string, cols: number, rows: number): void;
  kill(id: string): void;
  /** Detaches whichever sessions are currently attached to `socket` (called on WS close) —
   * the sessions keep running and start buffering output for a later re-attach. */
  detachSocket(socket: OutgoingSocket): void;
  has(id: string): boolean;
  dispose(): void;
}

/** Server-side PTY session registry: spawn/attach/write/resize/kill over the WS protocol in
 * packages/shared/src/protocol/ws.ts. Sessions outlive any single WebSocket connection — see
 * docs/decisions.md ("PTY reconnect protocol") for why attach/kill exist beyond SPEC's 4 types. */
export function createPtyManager(options: PtyManagerOptions): PtyManager {
  const shell = options.shell;
  const backlogMaxBytes = options.backlogMaxBytes ?? DEFAULT_BACKLOG_MAX_BYTES;
  const idleReapMs = options.idleReapMs ?? DEFAULT_IDLE_REAP_MS;

  const sessions = new Map<string, Session>();

  function send(session: Session, message: ServerWsMessage): void {
    if (session.socket && session.socket.readyState === WS_OPEN_READY_STATE) {
      session.socket.send(JSON.stringify(message));
    }
  }

  function pushBacklog(session: Session, chunk: string): void {
    session.backlog.push(chunk);
    session.backlogBytes += Buffer.byteLength(chunk, "utf8");
    while (session.backlogBytes > backlogMaxBytes && session.backlog.length > 1) {
      const dropped = session.backlog.shift();
      if (dropped) session.backlogBytes -= Buffer.byteLength(dropped, "utf8");
    }
  }

  function clearIdleReaper(session: Session): void {
    if (session.idleTimer) {
      clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }
  }

  function armIdleReaper(session: Session): void {
    clearIdleReaper(session);
    session.idleTimer = setTimeout(() => {
      if (!session.socket) kill(session.id);
    }, idleReapMs);
  }

  function attach(id: string, cols: number, rows: number, socket: OutgoingSocket): boolean {
    const session = sessions.get(id);
    if (!session) return false;
    clearIdleReaper(session);
    session.socket = socket;
    session.pty.resize(cols, rows);
    if (session.backlog.length) {
      send(session, { type: "pty:data", id, data: session.backlog.join("") });
      session.backlog = [];
      session.backlogBytes = 0;
    }
    return true;
  }

  function spawn(
    id: string,
    cols: number,
    rows: number,
    socket: OutgoingSocket,
    cwd?: string,
  ): void {
    if (sessions.has(id)) {
      // Duplicate spawn for a still-live session: re-attach rather than silently drop it.
      attach(id, cols, rows, socket);
      return;
    }

    const pty = spawnPty(shell, [], {
      name: "xterm-256color",
      cols,
      rows,
      cwd: cwd ?? options.cwd ?? process.env["HOME"] ?? os.homedir(),
      env: process.env as Record<string, string>,
    });

    const session: Session = { id, pty, socket, backlog: [], backlogBytes: 0, idleTimer: null };
    sessions.set(id, session);

    pty.onData((data) => {
      pushBacklog(session, data);
      send(session, { type: "pty:data", id, data });
    });
    pty.onExit(({ exitCode, signal }) => {
      send(session, { type: "pty:exit", id, exitCode, signal });
      clearIdleReaper(session);
      sessions.delete(id);
    });
  }

  function write(id: string, data: string): void {
    sessions.get(id)?.pty.write(data);
  }

  function resize(id: string, cols: number, rows: number): void {
    sessions.get(id)?.pty.resize(cols, rows);
  }

  function kill(id: string): void {
    const session = sessions.get(id);
    if (!session) return;
    clearIdleReaper(session);
    sessions.delete(id);
    session.pty.kill();
  }

  function detachSocket(socket: OutgoingSocket): void {
    for (const session of sessions.values()) {
      if (session.socket === socket) {
        session.socket = null;
        armIdleReaper(session);
      }
    }
  }

  return {
    spawn,
    attach,
    write,
    resize,
    kill,
    detachSocket,
    has: (id) => sessions.has(id),
    dispose() {
      for (const session of sessions.values()) {
        clearIdleReaper(session);
        session.pty.kill();
      }
      sessions.clear();
    },
  };
}
