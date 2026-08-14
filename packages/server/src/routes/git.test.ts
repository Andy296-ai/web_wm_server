import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

async function loginCookie(app: Awaited<ReturnType<typeof buildTestApp>>["app"]): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((res.headers["set-cookie"] as string) ?? "");
}

/** Sets up `<fsRoot>/repo` as a real git repo with a real initial commit. */
function initRepo(fsRoot: string): string {
  const repoPath = path.join(fsRoot, "repo");
  mkdirSync(repoPath);
  git(repoPath, "init", "-q");
  git(repoPath, "config", "user.email", "test@webos-tide.local");
  git(repoPath, "config", "user.name", "webOS Tide Test");
  writeFileSync(path.join(repoPath, "a.txt"), "a\n");
  git(repoPath, "add", "a.txt");
  git(repoPath, "commit", "-qm", "initial commit");
  return repoPath;
}

describe("/api/git — auth", () => {
  it("requires a session", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({ method: "GET", url: "/api/git/status?path=repo" });
    expect(res.statusCode).toBe(401);
    await app.close();
  });
});

describe("/api/git/status", () => {
  it("reports isRepo:false for a plain (non-git) folder", async () => {
    const { app, fsRoot } = await buildTestApp();
    mkdirSync(path.join(fsRoot, "plain"));
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/git/status?path=plain",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ isRepo: false });
    await app.close();
  });

  it("reports real status for a real repo", async () => {
    const { app, fsRoot } = await buildTestApp();
    initRepo(fsRoot);
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/git/status?path=repo",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ isRepo: true, staged: [], unstaged: [], untracked: [] });
    await app.close();
  });

  it("rejects a path that escapes the FS jail", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/git/status?path=..%2F..%2F..%2Fetc",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });
});

describe("/api/git — full real workflow over HTTP", () => {
  it("stage -> diff -> commit -> log -> push, all against real git", async () => {
    const { app, fsRoot } = await buildTestApp();
    const repoPath = initRepo(fsRoot);
    const remoteDir = path.join(fsRoot, "..", `remote-${Date.now()}`);
    git(fsRoot, "init", "-q", "--bare", remoteDir);
    git(repoPath, "remote", "add", "origin", remoteDir);
    git(
      repoPath,
      "push",
      "-q",
      "--set-upstream",
      "origin",
      git(repoPath, "branch", "--show-current"),
    );

    const cookie = await loginCookie(app);
    writeFileSync(path.join(repoPath, "a.txt"), "a changed\n");
    writeFileSync(path.join(repoPath, "new.txt"), "new file\n");

    // status shows the real unstaged edit + real untracked file
    let status = await app.inject({
      method: "GET",
      url: "/api/git/status?path=repo",
      headers: { cookie },
    });
    expect(status.json()).toMatchObject({
      unstaged: [{ path: "a.txt", status: "изменён" }],
      untracked: ["new.txt"],
    });

    // stage both
    for (const file of ["a.txt", "new.txt"]) {
      const res = await app.inject({
        method: "POST",
        url: "/api/git/stage",
        headers: { cookie, "content-type": "application/json" },
        payload: { path: "repo", file },
      });
      expect(res.statusCode).toBe(200);
    }

    status = await app.inject({
      method: "GET",
      url: "/api/git/status?path=repo",
      headers: { cookie },
    });
    const body = status.json() as { staged: Array<{ path: string }> };
    expect(body.staged.map((f) => f.path).sort()).toEqual(["a.txt", "new.txt"]);

    // real staged diff
    const diff = await app.inject({
      method: "GET",
      url: "/api/git/diff?path=repo&staged=1",
      headers: { cookie },
    });
    expect((diff.json() as { diff: string }).diff).toContain("+a changed");

    // unstage one
    const unstage = await app.inject({
      method: "POST",
      url: "/api/git/unstage",
      headers: { cookie, "content-type": "application/json" },
      payload: { path: "repo", file: "new.txt" },
    });
    expect(unstage.statusCode).toBe(200);

    // commit the remaining staged change
    const commit = await app.inject({
      method: "POST",
      url: "/api/git/commit",
      headers: { cookie, "content-type": "application/json" },
      payload: { path: "repo", message: "commit via http route" },
    });
    expect(commit.statusCode).toBe(200);

    // real log shows the new commit
    const log = await app.inject({
      method: "GET",
      url: "/api/git/log?path=repo",
      headers: { cookie },
    });
    const logBody = log.json() as { entries: Array<{ subject: string }> };
    expect(logBody.entries[0]?.subject).toBe("commit via http route");

    // real push to the real (throwaway, local) bare remote
    const push = await app.inject({
      method: "POST",
      url: "/api/git/push",
      headers: { cookie, "content-type": "application/json" },
      payload: { path: "repo" },
    });
    expect(push.statusCode).toBe(200);
    const remoteLog = git(remoteDir, "log", "--oneline", "-1");
    expect(remoteLog).toContain("commit via http route");

    await app.close();
  });
});
