import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "../app.js";
import { loadEnv } from "../env.js";

export const TEST_PASSWORD = "test-password";

/** Builds a fully wired app against an isolated temp webos.conf and FS jail root, so tests
 * never touch the real $HOME/~/.config/webos and don't collide with each other. */
export async function buildTestApp(overrides: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-test-"));
  const confPath = path.join(dir, "webos.conf");
  const fsRoot = mkdtempSync(path.join(os.tmpdir(), "webos-tide-test-fsroot-"));
  const env = loadEnv({
    ...process.env,
    AUTH_PASSWORD: TEST_PASSWORD,
    WEBSOS_CONF: confPath,
    WEBSOS_ROOT: fsRoot,
    COOKIE_SECURE: "false",
    // fish probes real terminal capabilities on start (OSC 10/11/4 color queries, DECRQSS,
    // kitty-keyboard-protocol) and blocks waiting for a reply. xterm.js answers those for real
    // users; a scripted test socket doesn't, so it hangs forever. bash doesn't probe — use it
    // for anything test-driven; fish stays the real runtime default (see docs/decisions.md).
    WEBSOS_SHELL: "bash",
    ...overrides,
  });
  const app = await buildApp({ env });
  return { app, confPath, fsRoot, env };
}

/** Pulls just the `name=value` pair out of a raw Set-Cookie header for use on the next request. */
export function extractCookiePair(setCookieHeader: string): string {
  return setCookieHeader.split(";")[0] ?? "";
}
