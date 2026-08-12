import os from "node:os";
import path from "node:path";
import { z } from "zod";

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  AUTH_PASSWORD: z.string().min(1, "AUTH_PASSWORD must be set"),
  WEBSOS_CONF: z.string().optional(),
  /** Shell for `pty:spawn`. Defaults to fish, falling back to bash if fish isn't on PATH. */
  WEBSOS_SHELL: z.string().optional(),
  /** Gates the `Secure` cookie attribute. Defaults to true (SPEC mandates a TLS-proxy in
   * production); set to "false" for plain-http local dev. */
  COOKIE_SECURE: z
    .string()
    .default("true")
    .transform((v) => v !== "false"),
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
