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
