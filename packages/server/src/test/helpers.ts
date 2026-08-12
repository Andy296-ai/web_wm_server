import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "../app.js";
import { loadEnv } from "../env.js";

export const TEST_PASSWORD = "test-password";

/** Builds a fully wired app against an isolated temp webos.conf, so tests never touch the real
 * ~/.config/webos/webos.conf and don't collide with each other. */
export async function buildTestApp(overrides: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-test-"));
  const confPath = path.join(dir, "webos.conf");
  const env = loadEnv({
    ...process.env,
    AUTH_PASSWORD: TEST_PASSWORD,
    WEBSOS_CONF: confPath,
    COOKIE_SECURE: "false",
    ...overrides,
  });
  const app = await buildApp({ env });
  return { app, confPath, env };
}

/** Pulls just the `name=value` pair out of a raw Set-Cookie header for use on the next request. */
export function extractCookiePair(setCookieHeader: string): string {
  return setCookieHeader.split(";")[0] ?? "";
}
