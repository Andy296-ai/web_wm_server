import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";
import { afterEach, describe, expect, it } from "vitest";

type TestApp = Awaited<ReturnType<typeof buildTestApp>>["app"];

async function loginCookie(app: TestApp): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((res.headers["set-cookie"] as string) ?? "");
}

let openApp: TestApp | undefined;
afterEach(async () => {
  if (openApp) await openApp.close();
  openApp = undefined;
});

describe("GET /api/fs/list", () => {
  it("lists entries, including hidden ones, sorted dirs-then-files alphabetically", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);

    mkdirSync(path.join(fsRoot, "zdir"));
    mkdirSync(path.join(fsRoot, "adir"));
    writeFileSync(path.join(fsRoot, "b.txt"), "b");
    writeFileSync(path.join(fsRoot, ".hidden"), "secret-ish");

    const res = await app.inject({ method: "GET", url: "/api/fs/list", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      entries: Array<{ name: string; isDir: boolean; hidden: boolean }>;
    };
    expect(body.entries.map((e) => e.name)).toEqual(["adir", "zdir", ".hidden", "b.txt"]);
    expect(body.entries.find((e) => e.name === ".hidden")?.hidden).toBe(true);
    expect(body.entries.find((e) => e.name === "b.txt")?.hidden).toBe(false);
  });

  it("requires a session", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const res = await app.inject({ method: "GET", url: "/api/fs/list" });
    expect(res.statusCode).toBe(401);
  });

  it("rejects a path that escapes the jail", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/fs/list?path=" + encodeURIComponent("../../../etc"),
      headers: { cookie },
    });
    expect(res.statusCode).toBe(400);
  });

  it("404s for a nonexistent directory", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/fs/list?path=nope",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe("GET /api/fs/read", () => {
  it("returns file text", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    writeFileSync(path.join(fsRoot, "note.txt"), "hello there");

    const res = await app.inject({
      method: "GET",
      url: "/api/fs/read?path=note.txt",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ text: "hello there" });
  });

  it("rejects a binary file (null byte sniff) with 415", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    writeFileSync(path.join(fsRoot, "bin.dat"), Buffer.from([0x00, 0x01, 0x02, 0xff]));

    const res = await app.inject({
      method: "GET",
      url: "/api/fs/read?path=bin.dat",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(415);
  });

  it("rejects reading a directory", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    mkdirSync(path.join(fsRoot, "adir"));

    const res = await app.inject({
      method: "GET",
      url: "/api/fs/read?path=adir",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(400);
  });

  it("404s for a nonexistent file", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/fs/read?path=nope.txt",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe("PUT /api/fs/write", () => {
  it("writes a file to disk", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);

    const res = await app.inject({
      method: "PUT",
      url: "/api/fs/write",
      headers: { cookie },
      payload: { path: "new.txt", text: "written content" },
    });
    expect(res.statusCode).toBe(200);
    expect(readFileSync(path.join(fsRoot, "new.txt"), "utf8")).toBe("written content");
  });

  it("404s when the parent directory doesn't exist", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "PUT",
      url: "/api/fs/write",
      headers: { cookie },
      payload: { path: "nodir/new.txt", text: "x" },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe("POST /api/fs/mkdir", () => {
  it("creates nested directories", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "POST",
      url: "/api/fs/mkdir",
      headers: { cookie },
      payload: { path: "a/b/c" },
    });
    expect(res.statusCode).toBe(200);
    expect(() => readFileSync(path.join(fsRoot, "a/b/c"))).toThrow(); // it's a dir, not readable as file
  });
});

describe("POST /api/fs/rename", () => {
  it("renames a file", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    writeFileSync(path.join(fsRoot, "old.txt"), "content");

    const res = await app.inject({
      method: "POST",
      url: "/api/fs/rename",
      headers: { cookie },
      payload: { from: "old.txt", to: "renamed.txt" },
    });
    expect(res.statusCode).toBe(200);
    expect(readFileSync(path.join(fsRoot, "renamed.txt"), "utf8")).toBe("content");
  });

  it("404s renaming a nonexistent file", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "POST",
      url: "/api/fs/rename",
      headers: { cookie },
      payload: { from: "nope.txt", to: "x.txt" },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe("DELETE /api/fs/delete", () => {
  it("deletes a file", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    writeFileSync(path.join(fsRoot, "gone.txt"), "x");

    const res = await app.inject({
      method: "DELETE",
      url: "/api/fs/delete?path=gone.txt",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(() => readFileSync(path.join(fsRoot, "gone.txt"))).toThrow();
  });

  it("recursively deletes a non-empty directory", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    mkdirSync(path.join(fsRoot, "adir"));
    writeFileSync(path.join(fsRoot, "adir", "f.txt"), "x");

    const res = await app.inject({
      method: "DELETE",
      url: "/api/fs/delete?path=adir",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
  });

  it("refuses to delete the jail root itself", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "DELETE",
      url: "/api/fs/delete?path=",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("POST /api/fs/upload", () => {
  it("streams the raw request body to disk", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);

    const res = await app.inject({
      method: "POST",
      url: "/api/fs/upload?path=uploaded.bin",
      headers: { cookie, "content-type": "application/octet-stream" },
      payload: Buffer.from("uploaded bytes here"),
    });
    expect(res.statusCode).toBe(200);
    expect(readFileSync(path.join(fsRoot, "uploaded.bin"), "utf8")).toBe("uploaded bytes here");
  });
});

describe("GET /api/fs/search", () => {
  it("finds files by a case-insensitive substring match, recursing into subdirectories", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    mkdirSync(path.join(fsRoot, "project", "src"), { recursive: true });
    writeFileSync(path.join(fsRoot, "project", "src", "Readme.md"), "x");
    writeFileSync(path.join(fsRoot, "top-level-readme.txt"), "x");
    writeFileSync(path.join(fsRoot, "unrelated.txt"), "x");

    const res = await app.inject({
      method: "GET",
      url: "/api/fs/search?q=" + encodeURIComponent("README"),
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { entries: Array<{ name: string; path: string; isDir: boolean }> };
    const names = body.entries.map((e) => e.name).sort();
    expect(names).toEqual(["Readme.md", "top-level-readme.txt"]);
    expect(body.entries.every((e) => e.isDir === false)).toBe(true);
  });

  it("never returns matches from inside node_modules or .git", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    mkdirSync(path.join(fsRoot, "node_modules", "some-pkg"), { recursive: true });
    writeFileSync(path.join(fsRoot, "node_modules", "some-pkg", "target.js"), "x");
    mkdirSync(path.join(fsRoot, ".git", "objects"), { recursive: true });
    writeFileSync(path.join(fsRoot, ".git", "objects", "target.pack"), "x");
    writeFileSync(path.join(fsRoot, "target.txt"), "x");

    const res = await app.inject({
      method: "GET",
      url: "/api/fs/search?q=target",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { entries: Array<{ path: string }> };
    expect(body.entries.map((e) => e.path)).toEqual(["target.txt"]);
  });

  it("requires a session", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const res = await app.inject({ method: "GET", url: "/api/fs/search?q=x" });
    expect(res.statusCode).toBe(401);
  });

  it("400s on an empty query", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({ method: "GET", url: "/api/fs/search?q=", headers: { cookie } });
    expect(res.statusCode).toBe(400);
  });

  it("returns no matches when nothing in the tree matches", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    writeFileSync(path.join(fsRoot, "something.txt"), "x");

    const res = await app.inject({
      method: "GET",
      url: "/api/fs/search?q=doesnotexist",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ entries: [] });
  });
});

describe("GET /api/fs/download", () => {
  it("serves the whole file with the right headers", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    writeFileSync(path.join(fsRoot, "report.txt"), "0123456789");

    const res = await app.inject({
      method: "GET",
      url: "/api/fs/download?path=report.txt",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe("0123456789");
    expect(res.headers["content-disposition"]).toContain("attachment");
    expect(res.headers["accept-ranges"]).toBe("bytes");
  });

  it("serves a byte range with 206 and Content-Range", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    writeFileSync(path.join(fsRoot, "report.txt"), "0123456789");

    const res = await app.inject({
      method: "GET",
      url: "/api/fs/download?path=report.txt",
      headers: { cookie, range: "bytes=2-5" },
    });
    expect(res.statusCode).toBe(206);
    expect(res.body).toBe("2345");
    expect(res.headers["content-range"]).toBe("bytes 2-5/10");
  });
});
