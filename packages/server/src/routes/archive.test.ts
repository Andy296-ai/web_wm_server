import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

async function loginCookie(app: Awaited<ReturnType<typeof buildTestApp>>["app"]): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((res.headers["set-cookie"] as string) ?? "");
}

describe("/api/archive — auth", () => {
  it("requires a session", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({
      method: "POST",
      url: "/api/archive/create",
      payload: { dirPath: "", sourceName: "a", destName: "a.zip", format: "zip" },
    });
    expect(res.statusCode).toBe(401);
    await app.close();
  });
});

describe("/api/archive/status", () => {
  it("reports real tool availability on this machine", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/archive/status",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { zip: boolean; unzip: boolean };
    expect(typeof body.zip).toBe("boolean");
    expect(typeof body.unzip).toBe("boolean");
    await app.close();
  });
});

describe("/api/archive — real create/extract round trip over HTTP", () => {
  it("creates a real tar.gz from a real file and extracts it back with identical content", async () => {
    const { app, fsRoot } = await buildTestApp();
    mkdirSync(path.join(fsRoot, "docs"));
    writeFileSync(path.join(fsRoot, "docs", "note.txt"), "real archived content\n");
    const cookie = await loginCookie(app);

    const create = await app.inject({
      method: "POST",
      url: "/api/archive/create",
      headers: { cookie, "content-type": "application/json" },
      payload: {
        dirPath: "docs",
        sourceName: "note.txt",
        destName: "note.tar.gz",
        format: "tar.gz",
      },
    });
    expect(create.statusCode).toBe(200);

    const list = await app.inject({
      method: "GET",
      url: "/api/fs/list?path=docs",
      headers: { cookie },
    });
    const entries = (list.json() as { entries: Array<{ name: string }> }).entries.map(
      (e) => e.name,
    );
    expect(entries).toContain("note.tar.gz");

    const extract = await app.inject({
      method: "POST",
      url: "/api/archive/extract",
      headers: { cookie, "content-type": "application/json" },
      payload: { dirPath: "docs", archiveName: "note.tar.gz" },
    });
    expect(extract.statusCode).toBe(200);
    expect(extract.json()).toEqual({ destPath: "docs/note" });

    const extracted = await app.inject({
      method: "GET",
      url: "/api/fs/read?path=docs/note/note.txt",
      headers: { cookie },
    });
    expect(extracted.statusCode).toBe(200);
    expect((extracted.json() as { text: string }).text).toBe("real archived content\n");

    await app.close();
  });

  it("rejects a dirPath that escapes the FS jail", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "POST",
      url: "/api/archive/create",
      headers: { cookie, "content-type": "application/json" },
      payload: {
        dirPath: "../../etc",
        sourceName: "passwd",
        destName: "out.tar.gz",
        format: "tar.gz",
      },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });

  it("rejects a sourceName containing a path separator", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "POST",
      url: "/api/archive/create",
      headers: { cookie, "content-type": "application/json" },
      payload: { dirPath: "", sourceName: "../escape", destName: "out.tar.gz", format: "tar.gz" },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });
});
