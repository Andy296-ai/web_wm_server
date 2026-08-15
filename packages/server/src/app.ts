import rateLimit from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import { SHARED_PACKAGE_NAME } from "@webos-tide/shared";
import Fastify from "fastify";
import {
  loadEnv,
  resolveConfPath,
  resolveDockerSocket,
  resolveFsRoot,
  resolveHyprSrc,
  type Env,
} from "./env.js";
import { registerAuth } from "./plugins/auth.js";
import { registerSecurity } from "./plugins/security.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerConfigRoutes } from "./routes/config.js";
import { registerDockerRoutes } from "./routes/docker.js";
import { registerArchiveRoutes } from "./routes/archive.js";
import { registerFsRoutes } from "./routes/fs.js";
import { registerGitRoutes } from "./routes/git.js";
import { registerMediaRoutes } from "./routes/media.js";
import { registerSystemdRoutes } from "./routes/systemd.js";
import { registerThemeRoutes } from "./routes/theme.js";
import { registerTranscodeRoutes } from "./routes/transcode.js";
import { registerWeatherRoutes } from "./routes/weather.js";
import { registerWsRoute } from "./routes/ws.js";
import { createConfigStore } from "./services/configStore.js";
import { createLogTailManager } from "./services/logTailManager.js";
import { createPtyManager } from "./services/ptyManager.js";
import { SysmonHub } from "./services/sysmonHub.js";
import { resolveShell } from "./util/resolveShell.js";

export interface BuildAppOptions {
  logger?: boolean;
  env?: Env;
}

export async function buildApp(options: BuildAppOptions = {}) {
  const env = options.env ?? loadEnv();
  // Terminal WS connections are long-lived by design; without this, app.close() would hang
  // waiting for every open terminal to disconnect on its own instead of shutting down.
  const app = Fastify({
    logger: options.logger ?? false,
    forceCloseConnections: true,
    bodyLimit: 512 * 1024 * 1024, // generous cap for /api/fs/upload (raw-stream, not buffered)
  });

  await registerSecurity(app);
  await app.register(rateLimit, { global: false });
  await registerAuth(app);
  await app.register(websocket);

  const configStore = await createConfigStore(resolveConfPath(env));
  const fsRoot = resolveFsRoot(env);
  const ptyManager = createPtyManager({ shell: resolveShell(env.WEBSOS_SHELL) });
  app.addHook("onClose", () => ptyManager.dispose());
  const sysmonHub = new SysmonHub();
  app.addHook("onClose", () => sysmonHub.dispose());
  const logTailManager = createLogTailManager();
  app.addHook("onClose", () => logTailManager.dispose());

  app.get("/api/health", async () => ({ ok: true, shared: SHARED_PACKAGE_NAME }));
  registerAuthRoutes(app, { authPassword: env.AUTH_PASSWORD, cookieSecure: env.COOKIE_SECURE });
  registerConfigRoutes(app, configStore);
  registerFsRoutes(app, fsRoot);
  registerMediaRoutes(app, fsRoot);
  registerTranscodeRoutes(app, fsRoot, env.TRANSCODE);
  registerThemeRoutes(app, resolveHyprSrc(env));
  registerDockerRoutes(app, resolveDockerSocket(env));
  registerGitRoutes(app, fsRoot);
  registerArchiveRoutes(app, fsRoot);
  registerSystemdRoutes(app);
  registerWeatherRoutes(app);
  registerWsRoute(app, ptyManager, fsRoot, sysmonHub, logTailManager);

  return app;
}
