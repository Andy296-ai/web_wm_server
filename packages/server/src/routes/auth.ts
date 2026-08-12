import { LoginRequestSchema } from "@webos-tide/shared";
import type { FastifyInstance } from "fastify";
import { SESSION_COOKIE_NAME, SESSION_TTL_MS } from "../constants.js";
import { safeEqual } from "../util/safeEqual.js";

export interface AuthRoutesOptions {
  authPassword: string;
  cookieSecure: boolean;
}

export function registerAuthRoutes(app: FastifyInstance, options: AuthRoutesOptions): void {
  app.post(
    "/api/auth/login",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const parsed = LoginRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_request" });
      }
      if (!safeEqual(parsed.data.password, options.authPassword)) {
        return reply.code(401).send({ error: "invalid_password" });
      }

      const token = app.sessions.create();
      // NB: do not `await` this — FastifyReply is itself thenable (resolves once the response
      // is sent), so awaiting it here would deadlock the handler against its own return.
      reply.setCookie(SESSION_COOKIE_NAME, token, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: options.cookieSecure,
        maxAge: SESSION_TTL_MS / 1000,
      });
      return { ok: true };
    },
  );

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE_NAME];
    if (token) app.sessions.destroy(token);
    reply.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
    return { ok: true };
  });
}
