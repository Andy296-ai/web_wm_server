import os from "node:os";
import path from "node:path";
import { z } from "zod";

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  AUTH_PASSWORD: z.string().min(1, "AUTH_PASSWORD must be set"),
  WEBSOS_CONF: z.string().optional(),
  /** Shell for `pty:spawn`. Defaults to fish, falling back to bash if fish isn't on PATH. */
  WEBSOS_SHELL: z.string().optional(),
  /** Jail root for /api/fs and /api/media. Defaults to $HOME. */
  WEBSOS_ROOT: z.string().optional(),
  /** When "1", /api/transcode is enabled — ffmpeg transcodes to HLS on demand for files the
   * browser's native <audio>/<video> failed to play directly. Off by default: ffmpeg is a real
   * process spawn per uncached file, not something to run unconditionally. */
  TRANSCODE: z
    .string()
    .default("0")
    .transform((v) => v === "1"),
  /** Gates the `Secure` cookie attribute. Defaults to true (SPEC mandates a TLS-proxy in
   * production); set to "false" for plain-http local dev. */
  COOKIE_SECURE: z
    .string()
    .default("true")
    .transform((v) => v !== "false"),
  /** Root of a Caelestia/Hyprland dotfile tree for `GET /api/theme/caelestia-scheme` (same
   * variable `pnpm import:hypr` reads). Defaults to ~/.config/hypr. */
  HYPR_SRC: z.string().optional(),
  /** Docker Engine API socket for /api/docker/*. Defaults to /var/run/docker.sock — the panel
   * only activates if this is actually reachable (no daemon/setup required by default; see
   * docs/decisions.md). */
  DOCKER_SOCKET: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${message}`);
  }
  return parsed.data;
}

/** `$WEBSOS_CONF` or `~/.config/webos/webos.conf`, per SPEC. */
export function resolveConfPath(env: Pick<Env, "WEBSOS_CONF">): string {
  return env.WEBSOS_CONF || path.join(os.homedir(), ".config", "webos", "webos.conf");
}

/** `$WEBSOS_ROOT` or `$HOME` — the FS jail root for /api/fs and /api/media. */
export function resolveFsRoot(env: Pick<Env, "WEBSOS_ROOT">): string {
  return env.WEBSOS_ROOT || os.homedir();
}

/** `$HYPR_SRC` or `~/.config/hypr` — same default `pnpm import:hypr` uses. */
export function resolveHyprSrc(env: Pick<Env, "HYPR_SRC">): string {
  return env.HYPR_SRC || path.join(os.homedir(), ".config", "hypr");
}

/** `$DOCKER_SOCKET` or the standard Linux path. */
export function resolveDockerSocket(env: Pick<Env, "DOCKER_SOCKET">): string {
  return env.DOCKER_SOCKET || "/var/run/docker.sock";
}
