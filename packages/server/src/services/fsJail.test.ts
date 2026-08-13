import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FsJailError, resolveSafePath } from "./fsJail.js";

function makeRoot(): string {
  return mkdtempSync(path.join(os.tmpdir(), "webos-tide-fsjail-test-"));
}

describe("resolveSafePath", () => {
  it("resolves a plain relative path inside root", async () => {
    const root = makeRoot();
    const resolved = await resolveSafePath(root, "docs/notes.txt");
    expect(resolved).toBe(path.join(root, "docs", "notes.txt"));
  });

  it("resolves the root itself for an empty path", async () => {
    const root = makeRoot();
    expect(await resolveSafePath(root, "")).toBe(root);
  });

  it("rejects a '../' escape", async () => {
    const root = makeRoot();
    await expect(resolveSafePath(root, "../outside.txt")).rejects.toThrow(FsJailError);
    await expect(resolveSafePath(root, "docs/../../outside.txt")).rejects.toThrow(FsJailError);
  });

  it("rejects a deeply nested '../' escape", async () => {
    const root = makeRoot();
    await expect(resolveSafePath(root, "a/b/c/../../../../etc/passwd")).rejects.toThrow(
      FsJailError,
    );
  });

  it("strips a leading slash instead of treating it as absolute", async () => {
    const root = makeRoot();
    const resolved = await resolveSafePath(root, "/docs/notes.txt");
    expect(resolved).toBe(path.join(root, "docs", "notes.txt"));
  });

  it("resolves a path whose file doesn't exist yet, as long as its ancestors are in-root", async () => {
    const root = makeRoot();
    mkdirSync(path.join(root, "docs"));
    const resolved = await resolveSafePath(root, "docs/new-file.txt");
    expect(resolved).toBe(path.join(root, "docs", "new-file.txt"));
  });

  it("resolves a target whose full parent chain doesn't exist yet either", async () => {
    const root = makeRoot();
    const resolved = await resolveSafePath(root, "a/b/c/new-file.txt");
    expect(resolved).toBe(path.join(root, "a", "b", "c", "new-file.txt"));
  });

  it("allows an in-jail symlink pointing to another in-jail location", async () => {
    const root = makeRoot();
    const realDir = path.join(root, "real");
    mkdirSync(realDir);
    writeFileSync(path.join(realDir, "f.txt"), "hi");
    symlinkSync(realDir, path.join(root, "link"), "dir");

    const resolved = await resolveSafePath(root, "link/f.txt");
    expect(resolved).toBe(path.join(root, "link", "f.txt"));
  });

  it("rejects a symlink that escapes root, even though the textual path looks in-jail", async () => {
    const root = makeRoot();
    const outside = mkdtempSync(path.join(os.tmpdir(), "webos-tide-fsjail-outside-"));
    writeFileSync(path.join(outside, "secret.txt"), "top secret");
    symlinkSync(outside, path.join(root, "escape"), "dir");

    await expect(resolveSafePath(root, "escape/secret.txt")).rejects.toThrow(FsJailError);
  });

  it("rejects a symlinked file (not just directory) that escapes root", async () => {
    const root = makeRoot();
    const outside = mkdtempSync(path.join(os.tmpdir(), "webos-tide-fsjail-outside-"));
    writeFileSync(path.join(outside, "secret.txt"), "top secret");
    symlinkSync(path.join(outside, "secret.txt"), path.join(root, "escape.txt"));

    await expect(resolveSafePath(root, "escape.txt")).rejects.toThrow(FsJailError);
  });
});
