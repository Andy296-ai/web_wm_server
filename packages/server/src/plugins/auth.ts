import fastifyCookie from "@fastify/cookie";
import type { FastifyInstance } from "fastify";
import { SESSION_COOKIE_NAME } from "../constants.js";
import { createSessionStore, type SessionStore } from "../services/sessionStore.js";

declare module "fastify" {
  interface FastifyInstance {
    sessions: SessionStore;
  }
}

/** Endpoints reachable without a session — everything else under /api requires one. */
const PUBLIC_PATHS = new Set(["/api/auth/login", "/api/health"]);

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
