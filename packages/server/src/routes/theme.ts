import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { importCaelestia } from "@webos-tide/shared";
import type { FastifyInstance } from "fastify";

/**
 * Live counterpart to `pnpm import:hypr` (packages/shared/src/cli/import-hypr.ts) — same
 * `importCaelestia` core, but triggered from the running UI instead of a one-shot CLI run, and
 * the client applies only the accent/border colors on top of the CURRENT config rather than
 * writing the whole generated webos.conf (see QuickSettings.tsx) — a "import my Caelestia
 * palette" action, not "replace my config with an import".
 */
export function registerThemeRoutes(app: FastifyInstance, hyprSrc: string): void {
  app.get("/api/theme/caelestia-scheme", async (_request, reply) => {
    const entryPath = path.join(hyprSrc, "hyprland.conf");
    if (!existsSync(entryPath)) {
      return reply.code(404).send({ error: `не найден ${entryPath}` });
    }
    const result = importCaelestia(entryPath, {
      readFile: (absPath) => readFileSync(absPath, "utf8"),
      homeDir: os.homedir(),
    });
    return result;
  });
}
