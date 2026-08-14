import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export class GitError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

interface RunResult {
  stdout: string;
  stderr: string;
}

/** Every git call in this file goes through here — `execFile` with an argv array, never a shell
 * string, so a commit message, branch name, or filename can never be interpreted as shell syntax
 * no matter what characters it contains. */
async function run(cwd: string, args: string[]): Promise<RunResult> {
  try {
    const { stdout, stderr } = await execFileAsync("git", args, {
      cwd,
      maxBuffer: 16 * 1024 * 1024,
      timeout: 20_000,
    });
    return { stdout, stderr };
  } catch (err) {
    const e = err as { stderr?: string; message?: string; code?: unknown };
    const detail = (e.stderr || e.message || "git завершился с ошибкой").trim();
    throw new GitError(detail, 502);
  }
}

export async function isGitRepo(dir: string): Promise<boolean> {
  try {
    const { stdout } = await run(dir, ["rev-parse", "--is-inside-work-tree"]);
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}

/** `symbolic-ref` (not `rev-parse --abbrev-ref HEAD`) so this still works on a brand-new repo
 * before the first commit exists — `rev-parse` errors on an unborn branch. */
export async function currentBranch(dir: string): Promise<string> {
  try {
    const { stdout } = await run(dir, ["symbolic-ref", "--short", "HEAD"]);
    return stdout.trim();
  } catch {
    return "HEAD"; // detached HEAD
  }
}

export interface FileChange {
  path: string;
  status: string;
}

export interface GitStatus {
  branch: string;
  staged: FileChange[];
  unstaged: FileChange[];
  untracked: string[];
}

const STATUS_LABELS: Record<string, string> = {
  M: "изменён",
  A: "добавлен",
  D: "удалён",
  R: "переименован",
  C: "скопирован",
  U: "конфликт",
};

function statusLabel(code: string): string {
  return STATUS_LABELS[code] ?? code;
}

/** Plain (non -z) `--porcelain` output, parsed line by line — `XY path` where X = index/staged
 * status, Y = worktree/unstaged status, ' ' = unchanged in that half. Renames render as
 * `old -> new`; the part after `->` is what's tracked here (the file's current path). */
export async function gitStatus(dir: string): Promise<GitStatus> {
  const [branch, { stdout }] = await Promise.all([
    currentBranch(dir),
    run(dir, ["status", "--porcelain"]),
  ]);

  const staged: FileChange[] = [];
  const unstaged: FileChange[] = [];
  const untracked: string[] = [];

  for (const line of stdout.split("\n")) {
    if (!line) continue;
    const x = line[0] as string;
    const y = line[1] as string;
    const rawPath = line.slice(3);
    const filePath = rawPath.includes(" -> ") ? (rawPath.split(" -> ")[1] as string) : rawPath;

    if (x === "?" && y === "?") {
      untracked.push(filePath);
      continue;
    }
    if (x !== " " && x !== "?") staged.push({ path: filePath, status: statusLabel(x) });
    if (y !== " " && y !== "?") unstaged.push({ path: filePath, status: statusLabel(y) });
  }

  return { branch, staged, unstaged, untracked };
}

export async function gitDiff(dir: string, file?: string, staged = false): Promise<string> {
  const args = ["diff"];
  if (staged) args.push("--staged");
  if (file) args.push("--", file);
  const { stdout } = await run(dir, args);
  return stdout;
}

export async function gitStage(dir: string, file: string): Promise<void> {
  await run(dir, ["add", "--", file]);
}

export async function gitUnstage(dir: string, file: string): Promise<void> {
  await run(dir, ["reset", "HEAD", "--", file]);
}

export async function gitCommit(dir: string, message: string): Promise<void> {
  if (!message.trim()) throw new GitError("Пустое сообщение коммита", 400);
  await run(dir, ["commit", "-m", message]);
}

export interface LogEntry {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
}

const RS = "\x1e"; // record separator
const US = "\x1f"; // unit separator

/** A brand-new repo before its first commit has an "unborn" HEAD — `git log` errors on it
 * ("does not have any commits yet") rather than printing nothing, so that case is checked for
 * up front and treated as a real, expected empty history instead of an error. */
export async function gitLog(dir: string, limit = 50): Promise<LogEntry[]> {
  try {
    await run(dir, ["rev-parse", "--verify", "-q", "HEAD"]);
  } catch {
    return [];
  }

  const { stdout } = await run(dir, [
    "log",
    `-n${limit}`,
    `--pretty=format:%H${US}%h${US}%an${US}%ad${US}%s${RS}`,
    "--date=iso-strict",
  ]);
  return stdout
    .split(RS)
    .map((rec) => rec.replace(/^\n/, ""))
    .filter(Boolean)
    .map((rec) => {
      const [hash, shortHash, author, date, subject] = rec.split(US);
      return {
        hash: hash ?? "",
        shortHash: shortHash ?? "",
        author: author ?? "",
        date: date ?? "",
        subject: subject ?? "",
      };
    });
}

export interface PushResult {
  output: string;
}

export async function gitPush(dir: string): Promise<PushResult> {
  const { stdout, stderr } = await run(dir, ["push"]);
  return { output: (stdout + stderr).trim() };
}
