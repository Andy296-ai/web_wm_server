import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

const execFileAsync = promisify(execFile);

type TestApp = Awaited<ReturnType<typeof buildTestApp>>["app"];

async function loginCookie(app: TestApp): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((res.headers["set-cookie"] as string) ?? "");
}

/** A real, tiny H.264/AAC .mp4 generated on the fly with ffmpeg's lavfi test sources — no
 * binary fixture checked into the repo, and it exercises the real ffmpeg transcode path (SPEC:
 * don't mock real functionality). */
async function makeTestVideo(dir: string, name: string): Promise<void> {
  await execFileAsync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "testsrc=size=64x64:duration=1:rate=10",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=1",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-c:a",
    "aac",
    "-t",
    "1",
    path.join(dir, name),
  ]);
}

let openApp: TestApp | undefined;

afterEach(async () => {
  if (openApp) await openApp.close();
  openApp = undefined;
});

describe("/api/transcode", () => {
  it("501s when TRANSCODE is disabled", async () => {
    const { app, fsRoot } = await buildTestApp({ TRANSCODE: "0" });
    openApp = app;
    const cookie = await loginCookie(app);
    await makeTestVideo(fsRoot, "clip.mp4");

    const res = await app.inject({
      method: "GET",
      url: "/api/transcode/playlist.m3u8?path=clip.mp4",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(501);
  });

  it("transcodes a real file to a playable HLS playlist + segment", async () => {
    const { app, fsRoot } = await buildTestApp({ TRANSCODE: "1" });
    openApp = app;
    const cookie = await loginCookie(app);
    await makeTestVideo(fsRoot, "clip.mp4");

    const playlistRes = await app.inject({
      method: "GET",
      url: "/api/transcode/playlist.m3u8?path=clip.mp4",
      headers: { cookie },
    });
    expect(playlistRes.statusCode).toBe(200);
    expect(playlistRes.headers["content-type"]).toContain("mpegurl");
    expect(playlistRes.body).toContain("#EXTM3U");

    const segMatch = playlistRes.body.match(
      /\/api\/transcode\/segment\.ts\?path=clip\.mp4&seg=seg\d{3}\.ts/,
    );
    expect(segMatch).toBeTruthy();

    const segRes = await app.inject({ method: "GET", url: segMatch![0], headers: { cookie } });
    expect(segRes.statusCode).toBe(200);
    expect(segRes.headers["content-type"]).toBe("video/mp2t");
    expect(segRes.rawPayload.length).toBeGreaterThan(0);
    expect(segRes.rawPayload[0]).toBe(0x47); // MPEG-TS sync byte

    // second request for the same, unchanged file reuses the cached playlist
    const cachedRes = await app.inject({
      method: "GET",
      url: "/api/transcode/playlist.m3u8?path=clip.mp4",
      headers: { cookie },
    });
    expect(cachedRes.statusCode).toBe(200);
    expect(cachedRes.body).toBe(playlistRes.body);
  }, 20000);

  it("rejects a path that escapes the FS jail", async () => {
    const { app } = await buildTestApp({ TRANSCODE: "1" });
    openApp = app;
    const cookie = await loginCookie(app);

    const res = await app.inject({
      method: "GET",
      url: `/api/transcode/playlist.m3u8?path=${encodeURIComponent("../../etc/passwd")}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(400);
  });

  it("404s for a source file that doesn't exist", async () => {
    const { app } = await buildTestApp({ TRANSCODE: "1" });
    openApp = app;
    const cookie = await loginCookie(app);

    const res = await app.inject({
      method: "GET",
      url: "/api/transcode/playlist.m3u8?path=nope.mp4",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
  });

  it("rejects a malformed segment name instead of touching the filesystem with it", async () => {
    const { app, fsRoot } = await buildTestApp({ TRANSCODE: "1" });
    openApp = app;
    const cookie = await loginCookie(app);
    await makeTestVideo(fsRoot, "clip.mp4");

    const res = await app.inject({
      method: "GET",
      url: `/api/transcode/segment.ts?path=clip.mp4&seg=${encodeURIComponent("../../../etc/passwd")}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(400);
  });
});
