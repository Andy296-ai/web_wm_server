import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FsEntry, FsListResponse } from "@webos-tide/shared";
import { FsJailError, resolveSafePath } from "./fsJail.js";

export class FsError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const MAX_TEXT_READ_BYTES = 5 * 1024 * 1024;
const BINARY_SNIFF_BYTES = 8000;

async function safe(root: string, relPath: string): Promise<string> {
  try {
    return await resolveSafePath(root, relPath);
  } catch (err) {
    if (err instanceof FsJailError) throw new FsError("invalid_path", 400);
    throw err;
  }
}

function toRelPath(root: string, absolute: string): string {
  return path.relative(root, absolute).split(path.sep).join("/");
}

function isNotFound(err: unknown): boolean {
  return err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT";
}

export async function list(root: string, relPath: string): Promise<FsListResponse> {
  const dir = await safe(root, relPath);
  let dirents;
  try {
    dirents = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (isNotFound(err)) throw new FsError("not_found", 404);
    throw err;
  }

  const entries: FsEntry[] = [];
  for (const dirent of dirents) {
    const abs = path.join(dir, dirent.name);
    let st;
    try {
      st = await stat(abs);
    } catch {
      continue; // broken symlink or a race with concurrent deletion — just skip it
    }
    entries.push({
      name: dirent.name,
      path: toRelPath(root, abs),
      isDir: st.isDirectory(),
      size: st.size,
      mtimeMs: st.mtimeMs,
      hidden: dirent.name.startsWith("."),
    });
  }
  entries.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));

  return { path: relPath, entries };
}

export async function readText(root: string, relPath: string): Promise<string> {
  const target = await safe(root, relPath);
  let st;
  try {
    st = await stat(target);
  } catch (err) {
    if (isNotFound(err)) throw new FsError("not_found", 404);
    throw err;
  }
  if (st.isDirectory()) throw new FsError("is_directory", 400);
  if (st.size > MAX_TEXT_READ_BYTES) throw new FsError("too_large", 413);

  const buf = await readFile(target);
  if (buf.subarray(0, BINARY_SNIFF_BYTES).includes(0)) throw new FsError("binary_file", 415);
  return buf.toString("utf8");
}

export async function writeText(root: string, relPath: string, text: string): Promise<void> {
  const target = await safe(root, relPath);
  try {
    await writeFile(target, text, "utf8");
  } catch (err) {
    if (isNotFound(err)) throw new FsError("parent_not_found", 404);
    throw err;
  }
}

export async function makeDir(root: string, relPath: string): Promise<void> {
  const target = await safe(root, relPath);
  await mkdir(target, { recursive: true });
}

export async function renameEntry(root: string, fromRel: string, toRel: string): Promise<void> {
  const from = await safe(root, fromRel);
  const to = await safe(root, toRel);
  if (from === root) throw new FsError("invalid_path", 400);
  try {
    await rename(from, to);
  } catch (err) {
    if (isNotFound(err)) throw new FsError("not_found", 404);
    throw err;
  }
}

export async function deleteEntry(root: string, relPath: string): Promise<void> {
  const target = await safe(root, relPath);
  if (target === root) throw new FsError("invalid_path", 400);
  try {
    await rm(target, { recursive: true });
  } catch (err) {
    if (isNotFound(err)) throw new FsError("not_found", 404);
    throw err;
  }
}

export interface FileStat {
  absolutePath: string;
  size: number;
  mtimeMs: number;
}

export async function statFile(root: string, relPath: string): Promise<FileStat> {
  const target = await safe(root, relPath);
  let st;
  try {
    st = await stat(target);
  } catch (err) {
    if (isNotFound(err)) throw new FsError("not_found", 404);
    throw err;
  }
  if (st.isDirectory()) throw new FsError("is_directory", 400);
  return { absolutePath: target, size: st.size, mtimeMs: st.mtimeMs };
}

export function openReadStream(absolutePath: string, start?: number, end?: number) {
  return createReadStream(absolutePath, start !== undefined ? { start, end } : undefined);
}

export async function resolveWritablePath(root: string, relPath: string): Promise<string> {
  return safe(root, relPath);
}

// ---- search ----

/** `node_modules`/`.git` are never what a user is looking for in a launcher search, and on a real
 * home directory they can dwarf everything else in file count — skipped outright (not entered,
 * not matched) rather than relying on the scan cap alone to route around them. */
const SEARCH_SKIP_DIRS = new Set(["node_modules", ".git"]);
const SEARCH_MAX_RESULTS = 40;
/** Hard ceiling on directory entries visited, independent of how many matched — bounds worst-case
 * latency on a home directory with hundreds of thousands of files even before any match is found. */
const SEARCH_MAX_SCANNED = 30000;

/**
 * Filename search from the jail root — files only (directories are traversed but never themselves
 * returned as a match; a launcher search is "find me a file to open", not "browse to a folder",
 * and Files.tsx has no way to open at an arbitrary starting path yet anyway). Directory entries
 * are checked via `dirent.isDirectory()`, which does NOT follow symlinks — deliberate, so a
 * symlink cycle can't turn this into an infinite walk.
 *
 * Walks breadth-first (level by level), NOT depth-first. On a real, large home directory a
 * depth-first walk can sink its entire scan budget into one early, deeply-nested, irrelevant
 * subtree (a big Composer `vendor/` or similar several levels down) before ever reaching a file
 * that was sitting right there in `~/Documents` the whole time — verified on this machine's real
 * `$HOME` (~800k files excluding node_modules/.git): a depth-first walk reached `~/Documents` only
 * after ~690,000 scanned entries, far past any sane cap. Breadth-first guarantees every direct
 * child of the root (typically a few dozen to a few hundred entries) is visited before descending
 * into any of them, so shallow, everyday files are always found fast regardless of how deep or
 * wide some unrelated subtree happens to be. See docs/decisions.md.
 *
 * `limits` defaults to the real production caps; tests override them with tiny values to prove
 * the breadth-first ordering deterministically without needing tens of thousands of real files.
 */
export async function search(
  root: string,
  query: string,
  limits: { maxResults?: number; maxScanned?: number } = {},
): Promise<FsEntry[]> {
  const maxResults = limits.maxResults ?? SEARCH_MAX_RESULTS;
  const maxScanned = limits.maxScanned ?? SEARCH_MAX_SCANNED;
  const q = query.toLowerCase();
  const results: FsEntry[] = [];
  let scanned = 0;
  let level: string[] = [root];

  while (level.length > 0 && results.length < maxResults && scanned < maxScanned) {
    const nextLevel: string[] = [];
    const listings = await Promise.all(
      level.map((dir) => readdir(dir, { withFileTypes: true }).catch(() => [])),
    );
    for (let i = 0; i < listings.length; i++) {
      const dir = level[i]!;
      for (const dirent of listings[i]!) {
        if (results.length >= maxResults || scanned >= maxScanned) break;
        scanned++;
        if (dirent.isDirectory()) {
          if (!SEARCH_SKIP_DIRS.has(dirent.name)) nextLevel.push(path.join(dir, dirent.name));
          continue;
        }
        if (!dirent.name.toLowerCase().includes(q)) continue;
        const abs = path.join(dir, dirent.name);
        let st;
        try {
          st = await stat(abs);
        } catch {
          continue; // broken symlink or a race with concurrent deletion
        }
        results.push({
          name: dirent.name,
          path: toRelPath(root, abs),
          isDir: false,
          size: st.size,
          mtimeMs: st.mtimeMs,
          hidden: dirent.name.startsWith("."),
        });
      }
    }
    level = nextLevel;
  }
  return results;
}
