import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export class ArchiveError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type ArchiveFormat = "zip" | "tar.gz";

async function run(cwd: string, cmd: string, args: string[]): Promise<{ stdout: string }> {
  try {
    return await execFileAsync(cmd, args, { cwd, maxBuffer: 32 * 1024 * 1024, timeout: 60_000 });
  } catch (err) {
    const e = err as { stderr?: string; message?: string; code?: unknown };
    if ((e as { code?: unknown }).code === "ENOENT") {
      throw new ArchiveError(`«${cmd}» не установлен на сервере`, 501);
    }
    throw new ArchiveError((e.stderr || e.message || `${cmd} завершился с ошибкой`).trim(), 502);
  }
}

async function toolAvailable(cmd: string): Promise<boolean> {
  try {
    await execFileAsync(cmd, ["-v"]);
    return true;
  } catch (err) {
    // any error OTHER than "binary not found" means the tool exists (it just didn't like -v,
    // or exited non-zero) — only ENOENT means it's genuinely not installed.
    return (err as { code?: unknown }).code !== "ENOENT";
  }
}

export function formatFromName(name: string): ArchiveFormat | null {
  if (name.endsWith(".zip")) return "zip";
  if (name.endsWith(".tar.gz") || name.endsWith(".tgz")) return "tar.gz";
  return null;
}

/**
 * Archives `sourceNames` (paths relative to `root`, already validated by the caller through the
 * same FS-jail guard every other /api/fs-adjacent route uses) into `destName` — also root-
 * relative. `tar`/`zip` both run with `cwd: root` so the archive stores JAIL-relative member
 * names, never the host's absolute path.
 */
export async function createArchive(
  root: string,
  sourceNames: string[],
  destName: string,
  format: ArchiveFormat,
): Promise<void> {
  if (sourceNames.length === 0) throw new ArchiveError("нечего архивировать");
  if (format === "zip") {
    await run(root, "zip", ["-r", "-q", destName, ...sourceNames]);
  } else {
    await run(root, "tar", ["-czf", destName, "--", ...sourceNames]);
  }
}

async function listEntries(
  root: string,
  archiveName: string,
  format: ArchiveFormat,
): Promise<string[]> {
  if (format === "zip") {
    const { stdout } = await run(root, "unzip", ["-Z1", archiveName]);
    return stdout.split("\n").filter(Boolean);
  }
  const { stdout } = await run(root, "tar", ["-tzf", archiveName]);
  return stdout.split("\n").filter(Boolean);
}

/** Guards against "zip slip"/"tar slip" — a crafted archive entry like `../../etc/passwd` that
 * would otherwise write outside the intended extraction folder. Every entry name is resolved
 * against `destDir` and checked the same way `resolveSafePath` checks a client-supplied path,
 * BEFORE any extraction happens — one bad entry aborts the whole extract, nothing partially
 * written. */
function assertEntriesStayInside(destDir: string, entries: string[]): void {
  for (const entry of entries) {
    const resolved = path.resolve(destDir, entry);
    if (resolved !== destDir && !resolved.startsWith(destDir + path.sep)) {
      throw new ArchiveError(`архив содержит путь за пределами каталога назначения: ${entry}`);
    }
  }
}

/**
 * Extracts `archiveName` (root-relative) into a new subfolder named after the archive itself
 * (`notes.zip` -> `notes/`) inside its own directory — the common "extract to folder" default
 * most archive managers use, rather than dumping every member loose into the current directory.
 */
export async function extractArchive(root: string, archiveName: string): Promise<string> {
  const format = formatFromName(archiveName);
  if (!format) throw new ArchiveError("неизвестный формат архива (ожидался .zip или .tar.gz/.tgz)");

  const entries = await listEntries(root, archiveName, format);

  const dir = path.dirname(archiveName);
  const base = path.basename(archiveName).replace(/\.(zip|tar\.gz|tgz)$/, "");
  const destRelDir = dir === "." ? base : path.join(dir, base);
  const destAbsDir = path.resolve(root, destRelDir);
  if (destAbsDir !== root && !destAbsDir.startsWith(root + path.sep)) {
    throw new ArchiveError("недопустимый путь назначения");
  }

  assertEntriesStayInside(destAbsDir, entries);
  await mkdir(destAbsDir, { recursive: true });

  if (format === "zip") {
    await run(root, "unzip", ["-o", "-q", archiveName, "-d", destRelDir]);
  } else {
    await run(root, "tar", ["-xzf", archiveName, "-C", destRelDir]);
  }
  return destRelDir;
}

export const zipAvailable = (): Promise<boolean> => toolAvailable("zip");
export const unzipAvailable = (): Promise<boolean> => toolAvailable("unzip");
