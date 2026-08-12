import rateLimit from "@fastify/rate-limit";
import { SHARED_PACKAGE_NAME } from "@webos-tide/shared";
import Fastify from "fastify";
import { loadEnv, resolveConfPath, type Env } from "./env.js";
import { registerAuth } from "./plugins/auth.js";
import { registerSecurity } from "./plugins/security.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerConfigRoutes } from "./routes/config.js";
import { createConfigStore } from "./services/configStore.js";

export interface BuildAppOptions {
  logger?: boolean;
  env?: Env;
}

export async function buildApp(options: BuildAppOptions = {}) {
  const env = options.env ?? loadEnv();
  const app = Fastify({ logger: options.logger ?? false });

  await registerSecurity(app);
  await app.register(rateLimit, { global: false });
  await registerAuth(app);

  const configStore = await createConfigStore(resolveConfPath(env));

  app.get("/api/health", async () => ({ ok: true, shared: SHARED_PACKAGE_NAME }));
  registerAuthRoutes(app, { authPassword: env.AUTH_PASSWORD, cookieSecure: env.COOKIE_SECURE });
  registerConfigRoutes(app, configStore);

  return app;
}
