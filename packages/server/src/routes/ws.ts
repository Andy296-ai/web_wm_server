import { ClientWsMessageSchema, type ServerWsMessage } from "@webos-tide/shared";
import type { FastifyInstance } from "fastify";
import { SESSION_COOKIE_NAME } from "../constants.js";
import { resolveSafePath } from "../services/fsJail.js";
import type { PtyManager } from "../services/ptyManager.js";
import { killProcess } from "../services/sysmon.js";
import type { SysmonHub } from "../services/sysmonHub.js";

/** Custom WS close code (4000-4999 range is reserved for application use) for an unauthenticated
 * connection — see the comment on PUBLIC_PATHS in plugins/auth.ts for why auth is enforced here
 * instead of rejecting the HTTP Upgrade request. */
const WS_CLOSE_UNAUTHORIZED = 4401;

export function registerWsRoute(
  app: FastifyInstance,
  ptyManager: PtyManager,
  fsRoot: string,
  sysmonHub: SysmonHub,
): void {
  app.get("/ws", { websocket: true }, (socket, request) => {
    const token = request.cookies[SESSION_COOKIE_NAME];
    if (!token || !app.sessions.touch(token)) {
      socket.close(WS_CLOSE_UNAUTHORIZED, "unauthorized");
      return;
    }

    socket.on("message", (raw) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const result = ClientWsMessageSchema.safeParse(parsed);
      if (!result.success) return;
      const msg = result.data;

      switch (msg.type) {
        case "pty:spawn":
          if (msg.cwd !== undefined) {
            // Resolved against the FS jail root — the shell itself isn't jailed once running,
            // this only picks its starting directory. See protocol/ws.ts's PtySpawnMessageSchema.
            resolveSafePath(fsRoot, msg.cwd)
              .then((abs) => ptyManager.spawn(msg.id, msg.cols, msg.rows, socket, abs))
              .catch(() => ptyManager.spawn(msg.id, msg.cols, msg.rows, socket));
          } else {
            ptyManager.spawn(msg.id, msg.cols, msg.rows, socket);
          }
          break;
        case "pty:attach":
          ptyManager.attach(msg.id, msg.cols, msg.rows, socket);
          break;
        case "pty:data":
          ptyManager.write(msg.id, msg.data);
          break;
        case "pty:resize":
          ptyManager.resize(msg.id, msg.cols, msg.rows);
          break;
        case "pty:kill":
          ptyManager.kill(msg.id);
          break;
        case "sysmon:subscribe":
          sysmonHub.subscribe(socket);
          break;
        case "sysmon:unsubscribe":
          sysmonHub.unsubscribe(socket);
          break;
        case "sysmon:kill": {
          const result = killProcess(msg.pid);
          const reply: ServerWsMessage = { type: "sysmon:killResult", pid: msg.pid, ...result };
          socket.send(JSON.stringify(reply));
          break;
        }
      }
    });

    socket.on("close", () => {
      ptyManager.detachSocket(socket);
      sysmonHub.unsubscribe(socket);
    });
  });
}
