import { ConfigPutRequestSchema } from "@webos-tide/shared";
import type { FastifyInstance } from "fastify";
import type { ConfigStore } from "../services/configStore.js";

export function registerConfigRoutes(app: FastifyInstance, configStore: ConfigStore): void {
  app.get("/api/config", async () => ({ text: configStore.getText() }));

  app.put("/api/config", async (request, reply) => {
    const parsed = ConfigPutRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_request" });
    }

    const result = await configStore.setText(parsed.data.text);
    if (!result.ok) {
      return reply.code(400).send({ errors: result.errors });
    }
    return { ok: true };
  });
}
