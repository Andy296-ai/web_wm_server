import { SystemdUnitQuerySchema } from "@webos-tide/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { SystemdError, listUnits, unitStatus } from "../services/systemd.js";

function handleError(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof SystemdError) return reply.code(err.status).send({ error: err.message });
  throw err;
}

/** Read-only (list-units / status) — see docs/decisions.md for why start/stop/restart/enable
 * were left out of scope here. */
export function registerSystemdRoutes(app: FastifyInstance): void {
  app.get("/api/systemd/units", async (_request, reply) => {
    try {
      return { units: await listUnits() };
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.get("/api/systemd/status", async (request, reply) => {
    const parsed = SystemdUnitQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      return { text: await unitStatus(parsed.data.unit) };
    } catch (err) {
      return handleError(err, reply);
    }
  });
}
