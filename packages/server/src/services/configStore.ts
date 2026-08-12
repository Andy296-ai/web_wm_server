import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_CONF, parseConf, type ConfigError } from "@webos-tide/shared";

export type SetTextResult = { ok: true } | { ok: false; errors: ConfigError[] };

export interface ConfigStore {
  getText(): string;
  setText(text: string): Promise<SetTextResult>;
}

function isNotFound(err: unknown): boolean {
  return err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT";
}

/** Reads (or bootstraps with DEFAULT_CONF) webos.conf at `confPath`, and validates+atomically
 * writes it back on updates. */
export async function createConfigStore(confPath: string): Promise<ConfigStore> {
  let text: string;
  try {
    text = await readFile(confPath, "utf8");
  } catch (err) {
    if (!isNotFound(err)) throw err;
    text = DEFAULT_CONF;
    await mkdir(path.dirname(confPath), { recursive: true });
    await writeFile(confPath, text, "utf8");
  }

  async function atomicWrite(next: string): Promise<void> {
    const tmpPath = `${confPath}.tmp-${process.pid}-${Date.now()}`;
    await writeFile(tmpPath, next, "utf8");
    await rename(tmpPath, confPath);
  }

  return {
    getText: () => text,
    async setText(next) {
      const parsed = parseConf(next);
      if (parsed.errors.length > 0) {
        return { ok: false, errors: parsed.errors };
      }
      await atomicWrite(next);
      text = next;
      return { ok: true };
    },
  };
}
