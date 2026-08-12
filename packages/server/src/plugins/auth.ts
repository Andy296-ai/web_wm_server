import fastifyCookie from "@fastify/cookie";
import type { FastifyInstance } from "fastify";
import { SESSION_COOKIE_NAME } from "../constants.js";
import { createSessionStore, type SessionStore } from "../services/sessionStore.js";

declare module "fastify" {
  interface FastifyInstance {
    sessions: SessionStore;
  }
}

/**
 * Endpoints this onRequest guard lets through without a session.
 *
 * /ws is included here too, but is NOT actually public — auth for it is enforced inside the
 * websocket handler itself (routes/ws.ts) by closing the socket post-upgrade instead of
 * rejecting the HTTP Upgrade request with a 401. Rejecting an Upgrade request at the HTTP layer
 * left the raw socket undetected by Fastify's own connection tracking (Node detaches it from
 * the HTTP server the moment the 'upgrade' event fires), which made app.close() hang waiting on
 * a socket it no longer knew about — even with forceCloseConnections. See docs/decisions.md.
 */
const PUBLIC_PATHS = new Set(["/api/auth/login", "/api/health", "/ws"]);

export async function registerAuth(app: FastifyInstance): Promise<void> {
  await app.register(fastifyCookie);

  const sessions = createSessionStore();
  app.decorate("sessions", sessions);

  app.addHook("onRequest", async (request, reply) => {
    const pathname = request.url.split("?")[0] ?? "";
    if (PUBLIC_PATHS.has(pathname)) return;

    const token = request.cookies[SESSION_COOKIE_NAME];
    if (!token || !sessions.touch(token)) {
      await reply.code(401).send({ error: "unauthorized" });
    }
  });
}
