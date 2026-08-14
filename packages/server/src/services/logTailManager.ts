import type { ServerWsMessage } from "@webos-tide/shared";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

/** Same narrow socket shape ptyManager.ts uses — real `ws.WebSocket` or a fake for tests. */
export interface OutgoingSocket {
  readyState: number;
  send(data: string): void;
}

const WS_OPEN_READY_STATE = 1;

interface Session {
  id: string;
  proc: ChildProcessWithoutNullStreams;
  socket: OutgoingSocket;
}

export interface LogTailManager {
  /** `absPath` must already be jail-validated by the caller (same as ptyManager's `cwd`) — this
   * module just runs `tail -f` on it. */
  start(id: string, absPath: string, socket: OutgoingSocket): void;
  stop(id: string): void;
  detachSocket(socket: OutgoingSocket): void;
  has(id: string): boolean;
  dispose(): void;
}

/**
 * One real `tail -f -n 200` child process per session id — mirrors ptyManager.ts's shape but
 * deliberately simpler: no reconnect/backlog-replay, since re-subscribing just starts a fresh
 * `tail -f` (its own `-n 200` already replays recent lines) rather than needing to resume a
 * server-buffered backlog like a live shell session would.
 */
export function createLogTailManager(): LogTailManager {
  const sessions = new Map<string, Session>();

  function send(session: Session, message: ServerWsMessage): void {
    if (session.socket.readyState === WS_OPEN_READY_STATE) {
      session.socket.send(JSON.stringify(message));
    }
  }

  function start(id: string, absPath: string, socket: OutgoingSocket): void {
    stop(id); // replace any prior session under the same id

    const proc = spawn("tail", ["-n", "200", "-f", "--", absPath], { stdio: "pipe" });
    const session: Session = { id, proc, socket };
    sessions.set(id, session);

    proc.stdout.on("data", (chunk: Buffer) => {
      send(session, { type: "logtail:data", id, data: chunk.toString("utf8") });
    });

    let stderrText = "";
    proc.stderr.on("data", (chunk: Buffer) => {
      stderrText += chunk.toString("utf8");
    });

    proc.on("error", (err) => {
      send(session, { type: "logtail:end", id, error: err.message });
      sessions.delete(id);
    });
    proc.on("exit", (code) => {
      if (sessions.get(id) !== session) return; // already replaced/stopped
      sessions.delete(id);
      if (code !== 0) {
        send(session, {
          type: "logtail:end",
          id,
          error: stderrText.trim() || `tail exited (${code})`,
        });
      } else {
        send(session, { type: "logtail:end", id });
      }
    });
  }

  function stop(id: string): void {
    const session = sessions.get(id);
    if (!session) return;
    sessions.delete(id);
    session.proc.kill();
  }

  function detachSocket(socket: OutgoingSocket): void {
    for (const session of sessions.values()) {
      if (session.socket === socket) stop(session.id);
    }
  }

  return {
    start,
    stop,
    detachSocket,
    has: (id) => sessions.has(id),
    dispose() {
      for (const session of sessions.values()) session.proc.kill();
      sessions.clear();
    },
  };
}
