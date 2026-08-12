import Fastify from "fastify";
import { SHARED_PACKAGE_NAME } from "@webos-tide/shared";

export interface BuildAppOptions {
  logger?: boolean;
}

export function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({ logger: options.logger ?? false });

  app.get("/api/health", async () => ({ ok: true, shared: SHARED_PACKAGE_NAME }));

  return app;
}
