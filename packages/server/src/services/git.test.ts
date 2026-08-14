import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  GitError,
  currentBranch,
  gitCommit,
  gitDiff,
  gitLog,
  gitPush,
  gitStage,
  gitStatus,
  gitUnstage,
  isGitRepo,
} from "./git.js";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-git-test-"));
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "test@webos-tide.local");
  git(dir, "config", "user.name", "webOS Tide Test");
});

describe("isGitRepo", () => {
  it("is true for a real git repo", async () => {
    expect(await isGitRepo(dir)).toBe(true);
  });

  it("is false for a plain directory", async () => {
    const plain = mkdtempSync(path.join(os.tmpdir(), "webos-tide-nogit-test-"));
    expect(await isGitRepo(plain)).toBe(false);
  });
});

describe("currentBranch", () => {
  it("works before any commit exists (unborn branch)", async () => {
    const branch = await currentBranch(dir);
    expect(branch.length).toBeGreaterThan(0);
  });

  it("reports the real branch name after a commit", async () => {
    writeFileSync(path.join(dir, "a.txt"), "a\n");
    git(dir, "add", "a.txt");
    git(dir, "commit", "-qm", "first");
    const branch = await currentBranch(dir);
    expect(branch).toBe(git(dir, "branch", "--show-current"));
  });
});

describe("gitStatus", () => {
  it("reports real untracked files", async () => {
    writeFileSync(path.join(dir, "new.txt"), "hello\n");
    const status = await gitStatus(dir);
    expect(status.untracked).toEqual(["new.txt"]);
    expect(status.staged).toEqual([]);
    expect(status.unstaged).toEqual([]);
  });

  it("reports real staged vs unstaged changes separately", async () => {
    writeFileSync(path.join(dir, "a.txt"), "a\n");
    git(dir, "add", "a.txt");
    git(dir, "commit", "-qm", "first");

    writeFileSync(path.join(dir, "a.txt"), "a changed\n");
    git(dir, "add", "a.txt"); // stage the change
    writeFileSync(path.join(dir, "a.txt"), "a changed again\n"); // further unstaged edit

    const status = await gitStatus(dir);
    expect(status.staged).toEqual([{ path: "a.txt", status: "изменён" }]);
    expect(status.unstaged).toEqual([{ path: "a.txt", status: "изменён" }]);
  });
});

describe("gitStage / gitUnstage", () => {
  it("really moves a real file between untracked and staged", async () => {
    writeFileSync(path.join(dir, "new.txt"), "hello\n");
    await gitStage(dir, "new.txt");

    let status = await gitStatus(dir);
    expect(status.staged).toEqual([{ path: "new.txt", status: "добавлен" }]);
    expect(status.untracked).toEqual([]);

    await gitUnstage(dir, "new.txt");
    status = await gitStatus(dir);
    expect(status.staged).toEqual([]);
    expect(status.untracked).toEqual(["new.txt"]);
  });
});

describe("gitDiff", () => {
  it("shows a real unified diff for an unstaged change", async () => {
    writeFileSync(path.join(dir, "a.txt"), "line1\n");
    git(dir, "add", "a.txt");
    git(dir, "commit", "-qm", "first");
    writeFileSync(path.join(dir, "a.txt"), "line1 changed\n");

    const diff = await gitDiff(dir);
    expect(diff).toContain("-line1");
    expect(diff).toContain("+line1 changed");
  });

  it("shows a real diff for a staged change with --staged", async () => {
    writeFileSync(path.join(dir, "a.txt"), "line1\n");
    git(dir, "add", "a.txt");
    git(dir, "commit", "-qm", "first");
    writeFileSync(path.join(dir, "a.txt"), "line1 staged\n");
    git(dir, "add", "a.txt");

    const unstagedDiff = await gitDiff(dir, undefined, false);
    expect(unstagedDiff).toBe("");
    const stagedDiff = await gitDiff(dir, undefined, true);
    expect(stagedDiff).toContain("+line1 staged");
  });
});

describe("gitCommit", () => {
  it("really creates a commit visible in git log", async () => {
    writeFileSync(path.join(dir, "a.txt"), "a\n");
    await gitStage(dir, "a.txt");
    await gitCommit(dir, "real commit via service");

    const log = git(dir, "log", "--oneline", "-1");
    expect(log).toContain("real commit via service");
  });

  it("throws a clear error for an empty message", async () => {
    await expect(gitCommit(dir, "   ")).rejects.toBeInstanceOf(GitError);
  });

  it("throws when there's nothing staged to commit", async () => {
    await expect(gitCommit(dir, "nothing to commit")).rejects.toBeInstanceOf(GitError);
  });
});

describe("gitLog", () => {
  it("parses real commits in newest-first order with all fields populated", async () => {
    writeFileSync(path.join(dir, "a.txt"), "a\n");
    git(dir, "add", "a.txt");
    git(dir, "commit", "-qm", "first commit");
    writeFileSync(path.join(dir, "b.txt"), "b\n");
    git(dir, "add", "b.txt");
    git(dir, "commit", "-qm", "second commit");

    const entries = await gitLog(dir, 10);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.subject).toBe("second commit");
    expect(entries[1]?.subject).toBe("first commit");
    for (const e of entries) {
      expect(e.hash).toHaveLength(40);
      expect(e.shortHash.length).toBeGreaterThan(0);
      expect(e.author).toBe("webOS Tide Test");
      expect(e.date.length).toBeGreaterThan(0);
    }
  });

  it("respects the limit", async () => {
    for (let i = 0; i < 5; i++) {
      writeFileSync(path.join(dir, "a.txt"), String(i));
      git(dir, "add", "a.txt");
      git(dir, "commit", "-qm", `commit ${i}`);
    }
    const entries = await gitLog(dir, 2);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.subject).toBe("commit 4");
  });

  it("returns an empty array for a repo with no commits yet", async () => {
    expect(await gitLog(dir)).toEqual([]);
  });
});

describe("gitPush", () => {
  let remoteDir: string;

  beforeEach(() => {
    remoteDir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-git-remote-"));
    git(remoteDir, "init", "-q", "--bare");
    git(dir, "remote", "add", "origin", remoteDir);
  });

  it("really pushes real commits to a real (local, throwaway) bare remote", async () => {
    writeFileSync(path.join(dir, "a.txt"), "a\n");
    git(dir, "add", "a.txt");
    git(dir, "commit", "-qm", "pushed commit");
    const branch = git(dir, "branch", "--show-current");
    git(dir, "push", "-q", "--set-upstream", "origin", branch);

    // reset upstream tracking removed by the manual push above isn't needed — call gitPush()
    // itself for a second, real commit to prove OUR function does the real push, not just setup
    writeFileSync(path.join(dir, "b.txt"), "b\n");
    git(dir, "add", "b.txt");
    git(dir, "commit", "-qm", "second pushed commit");

    await gitPush(dir);

    const remoteLog = git(remoteDir, "log", "--oneline", "-1");
    expect(remoteLog).toContain("second pushed commit");
  });

  it("throws a clear GitError when there's no upstream configured", async () => {
    writeFileSync(path.join(dir, "a.txt"), "a\n");
    git(dir, "add", "a.txt");
    git(dir, "commit", "-qm", "no upstream yet");
    await expect(gitPush(dir)).rejects.toBeInstanceOf(GitError);
  });
});
