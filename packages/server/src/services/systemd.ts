import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export class SystemdError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

/**
 * Read-only by design (list-units / status only — no start/stop/restart/enable). Not something
 * the user explicitly asked for beyond "unit status"; kept to viewing rather than managing units
 * as the conservative default for a feature that can reach arbitrary system services, not just
 * containers or a jailed filesystem. See docs/decisions.md.
 */
async function run(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("systemctl", args, {
      maxBuffer: 8 * 1024 * 1024,
      timeout: 10_000,
      env: { ...process.env, SYSTEMD_COLORS: "0" },
    });
    return stdout;
  } catch (err) {
    const e = err as { stderr?: string; message?: string; code?: unknown; stdout?: string };
    if ((e as { code?: unknown }).code === "ENOENT") {
      throw new SystemdError("systemctl не найден на сервере", 501);
    }
    // `systemctl status` on an inactive/failed unit exits non-zero but still prints real,
    // useful status text to stdout — that's not a real error, surface the text instead.
    if (e.stdout) return e.stdout;
    throw new SystemdError((e.stderr || e.message || "systemctl завершился с ошибкой").trim());
  }
}

export interface UnitSummary {
  unit: string;
  load: string;
  active: string;
  sub: string;
  description: string;
}

export async function listUnits(): Promise<UnitSummary[]> {
  const stdout = await run([
    "list-units",
    "--all",
    "--no-pager",
    "--no-legend",
    "--plain",
    "--type=service",
  ]);
  return stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const m = /^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s*(.*)$/.exec(line);
      if (!m) return null;
      const [, unit, load, active, sub, description] = m;
      return {
        unit: unit ?? "",
        load: load ?? "",
        active: active ?? "",
        sub: sub ?? "",
        description: description ?? "",
      };
    })
    .filter((u): u is UnitSummary => u !== null);
}

/** Not validated against a strict unit-name pattern — `execFile`'s argv array already makes
 * this safe against shell injection regardless of content, and systemd itself rejects a
 * nonexistent/malformed unit name with a clear error `run()` surfaces (from stdout, per above). */
export async function unitStatus(unit: string): Promise<string> {
  return run(["status", unit, "--no-pager", "-l"]);
}
