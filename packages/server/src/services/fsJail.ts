import { realpath } from "node:fs/promises";
import path from "node:path";

export class FsJailError extends Error {}

function isNotFound(err: unknown): boolean {
  return err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT";
}

/** Realpath's the deepest ancestor of `target` that actually exists, then re-appends whatever
 * tail components don't exist yet (unresolved — they can't be symlinks if they don't exist). */
async function realpathExistingAncestor(target: string): Promise<string> {
  let current = target;
  const tail: string[] = [];
  for (;;) {
    try {
      const real = await realpath(current);
      return tail.length ? path.join(real, ...tail.reverse()) : real;
    } catch (err) {
      if (!isNotFound(err)) throw err;
      const parent = path.dirname(current);
      if (parent === current) return current; // reached filesystem root; give up gracefully
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

/**
 * Resolves a client-supplied relative path against `root`, rejecting `../` escapes and
 * symlink-based escapes (an in-jail symlink pointing outside root). Returns the absolute path
 * to actually use for the fs operation — always call this before touching the filesystem with
 * any client-supplied path.
 */
export async function resolveSafePath(root: string, relPath: string): Promise<string> {
  const normalizedRel = relPath.replace(/^[/\\]+/, "");
  const resolved = path.resolve(root, normalizedRel);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new FsJailError("path escapes root");
  }

  const real = await realpathExistingAncestor(resolved);
  if (real !== root && !real.startsWith(root + path.sep)) {
    throw new FsJailError("path escapes root via symlink");
  }

  return resolved;
}
