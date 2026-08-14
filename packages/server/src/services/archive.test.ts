import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ArchiveError, createArchive, extractArchive, formatFromName } from "./archive.js";

function makeRoot(): string {
  return mkdtempSync(path.join(os.tmpdir(), "webos-tide-archive-test-"));
}

describe("formatFromName", () => {
  it("recognizes .zip, .tar.gz, .tgz", () => {
    expect(formatFromName("a.zip")).toBe("zip");
    expect(formatFromName("a.tar.gz")).toBe("tar.gz");
    expect(formatFromName("a.tgz")).toBe("tar.gz");
  });

  it("returns null for anything else", () => {
    expect(formatFromName("a.rar")).toBeNull();
    expect(formatFromName("a.txt")).toBeNull();
  });
});

describe("createArchive / extractArchive — real tar.gz round trip", () => {
  it("really zips real files and really extracts them back with identical content", async () => {
    const root = makeRoot();
    mkdirSync(path.join(root, "project"));
    writeFileSync(path.join(root, "project", "a.txt"), "hello a\n");
    writeFileSync(path.join(root, "project", "b.txt"), "hello b\n");

    await createArchive(root, ["project"], "project.tar.gz", "tar.gz");
    expect(existsSync(path.join(root, "project.tar.gz"))).toBe(true);

    const destRel = await extractArchive(root, "project.tar.gz");
    expect(destRel).toBe("project");

    const extractedA = readFileSync(path.join(root, destRel, "project", "a.txt"), "utf8");
    const extractedB = readFileSync(path.join(root, destRel, "project", "b.txt"), "utf8");
    expect(extractedA).toBe("hello a\n");
    expect(extractedB).toBe("hello b\n");
  });
});

describe("createArchive / extractArchive — real zip round trip", () => {
  it("really zips and unzips real files with identical content", async () => {
    const root = makeRoot();
    writeFileSync(path.join(root, "note.txt"), "a real note\n");

    await createArchive(root, ["note.txt"], "note.zip", "zip");
    expect(existsSync(path.join(root, "note.zip"))).toBe(true);

    const destRel = await extractArchive(root, "note.zip");
    const extracted = readFileSync(path.join(root, destRel, "note.txt"), "utf8");
    expect(extracted).toBe("a real note\n");
  });
});

describe("createArchive — errors", () => {
  it("throws for an empty source list", async () => {
    const root = makeRoot();
    await expect(createArchive(root, [], "out.zip", "zip")).rejects.toBeInstanceOf(ArchiveError);
  });
});

describe("extractArchive — path traversal protection ('zip slip')", () => {
  it("refuses to extract a real tar with a ../ member name, and writes nothing", async () => {
    const root = makeRoot();
    const victimMarker = path.join(root, "..", `webos-tide-zipslip-victim-${Date.now()}.txt`);
    writeFileSync(victimMarker, "should never be overwritten\n");

    // build a REAL, valid tar.gz whose stored member name is "../<marker>" via GNU tar's
    // --transform — a genuine malicious-archive shape, not a synthetic/fake one.
    const payloadDir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-archive-payload-"));
    writeFileSync(path.join(payloadDir, "payload.txt"), "attacker content\n");
    const evilName = path.basename(victimMarker);
    execFileSync("tar", [
      "-czf",
      path.join(root, "evil.tar.gz"),
      "-C",
      payloadDir,
      `--transform=s,^payload.txt,../${evilName},`,
      "payload.txt",
    ]);

    await expect(extractArchive(root, "evil.tar.gz")).rejects.toBeInstanceOf(ArchiveError);

    // the victim file outside root must be untouched — the whole point of the guard
    expect(readFileSync(victimMarker, "utf8")).toBe("should never be overwritten\n");
    // and nothing should have been extracted into root either
    expect(existsSync(path.join(root, "evil"))).toBe(false);
  });
});
