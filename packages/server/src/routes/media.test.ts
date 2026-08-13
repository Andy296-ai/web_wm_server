import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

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

describe("GET /api/media/*", () => {
  it("streams a file inline (no attachment disposition) with the right mime type", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    writeFileSync(path.join(fsRoot, "song.mp3"), "fake-mp3-bytes");

    const res = await app.inject({
      method: "GET",
      url: "/api/media/song.mp3",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe("fake-mp3-bytes");
    expect(res.headers["content-type"]).toBe("audio/mpeg");
    expect(res.headers["content-disposition"]).toBeUndefined();
  });

  it("supports a nested path", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const { mkdirSync } = await import("node:fs");
    mkdirSync(path.join(fsRoot, "Music"));
    writeFileSync(path.join(fsRoot, "Music", "track.flac"), "flac-bytes");

    const res = await app.inject({
      method: "GET",
      url: "/api/media/Music/track.flac",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("audio/flac");
  });

  it("serves a byte range with 206", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    writeFileSync(path.join(fsRoot, "clip.mp4"), "0123456789");

    const res = await app.inject({
      method: "GET",
      url: "/api/media/clip.mp4",
      headers: { cookie, range: "bytes=0-3" },
    });
    expect(res.statusCode).toBe(206);
    expect(res.body).toBe("0123");
    expect(res.headers["content-range"]).toBe("bytes 0-3/10");
  });

  it("requires a session", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const res = await app.inject({ method: "GET", url: "/api/media/song.mp3" });
    expect(res.statusCode).toBe(401);
  });

  it("404s for a nonexistent file", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/media/nope.mp3",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
  });

  it("rejects a path that escapes the jail", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/media/" + encodeURIComponent("../../../etc/passwd"),
      headers: { cookie },
    });
    expect(res.statusCode).toBe(400);
  });
});
