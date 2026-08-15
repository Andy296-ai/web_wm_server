import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { search } from "./fsService.js";

describe("search", () => {
  it("finds a shallow match even when a sibling hides a much deeper, wider subtree", async () => {
    // Regression test for a real bug found via live testing against this machine's actual $HOME:
    // a depth-first walk sank its whole scan budget into one early subtree before ever reaching a
    // file that was one level deep the whole time. This reproduces that shape (one huge decoy
    // subtree next to one shallow match) — under the old depth-first code this fails whenever the
    // decoy is visited first; breadth-first finds the match regardless of iteration order, because
    // every depth-1 directory's children are read as a single batch before descending into any of
    // them.
    const root = mkdtempSync(path.join(os.tmpdir(), "webos-tide-search-test-"));
    let deep = path.join(root, "deep-tree");
    mkdirSync(deep, { recursive: true });
    for (let level = 0; level < 20; level++) {
      for (let i = 0; i < 10; i++) writeFileSync(path.join(deep, `noise-${level}-${i}.txt`), "x");
      deep = path.join(deep, `level-${level}`);
      mkdirSync(deep, { recursive: true });
    }
    mkdirSync(path.join(root, "shallow-match"), { recursive: true });
    writeFileSync(path.join(root, "shallow-match", "target.txt"), "x");

    const entries = await search(root, "target", { maxScanned: 60 });
    expect(entries.map((e) => e.path)).toEqual(["shallow-match/target.txt"]);
  });

  it("visits every directory at one level before descending into any of them", async () => {
    // Deterministic version of the above, independent of filesystem readdir ordering: two
    // sibling directories, each with one matching file one level down. A cap that only covers
    // the 2 depth-1 entries (not their contents) must find nothing; a cap that also covers their
    // combined depth-2 contents must find both — proving the walk is strictly level-by-level.
    const root = mkdtempSync(path.join(os.tmpdir(), "webos-tide-search-test-"));
    mkdirSync(path.join(root, "dirA"));
    writeFileSync(path.join(root, "dirA", "target-a.txt"), "x");
    mkdirSync(path.join(root, "dirB"));
    writeFileSync(path.join(root, "dirB", "target-b.txt"), "x");

    const tooTight = await search(root, "target", { maxScanned: 2 });
    expect(tooTight).toEqual([]);

    const enough = await search(root, "target", { maxScanned: 4 });
    expect(enough.map((e) => e.name).sort()).toEqual(["target-a.txt", "target-b.txt"]);
  });

  it("stops once maxResults is reached", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "webos-tide-search-test-"));
    for (let i = 0; i < 10; i++) writeFileSync(path.join(root, `match-${i}.txt`), "x");

    const entries = await search(root, "match", { maxResults: 3 });
    expect(entries).toHaveLength(3);
  });
});
