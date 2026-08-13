import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const CACHE_ROOT = path.join(os.tmpdir(), "webos-tide-transcode");
const SEGMENT_NAME_RE = /^seg\d{3}\.ts$/;

export class TranscodeError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function isValidSegmentName(name: string): boolean {
  return SEGMENT_NAME_RE.test(name);
}

function cacheKeyFor(absolutePath: string, mtimeMs: number, size: number): string {
  return createHash("sha256").update(`${absolutePath}:${mtimeMs}:${size}`).digest("hex");
}

function runFfmpeg(input: string, outDir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", [
      "-y",
      "-i",
      input,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-c:a",
      "aac",
      "-ac",
      "2",
      "-f",
      "hls",
      "-hls_time",
      "6",
      "-hls_playlist_type",
      "vod",
      "-hls_segment_filename",
      path.join(outDir, "seg%03d.ts"),
      path.join(outDir, "index.m3u8"),
    ]);
    let stderr = "";
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });
    proc.on("error", (err) => {
      reject(new TranscodeError(`ffmpeg unavailable: ${err.message}`, 501));
    });
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new TranscodeError(`ffmpeg exited with code ${code}: ${stderr}`, 500));
    });
  });
}

const inFlight = new Map<string, Promise<string>>();

/**
 * Transcodes `absolutePath` to an HLS VOD playlist (H.264/AAC .ts segments) with ffmpeg, cached
 * by content hash (absolute path + mtime + size) so repeat requests for the same, unchanged file
 * reuse the earlier output instead of re-encoding. There's no partial/live playlist — ffmpeg runs
 * to completion before this resolves, so playback only starts once the whole file has been
 * transcoded once; see docs/decisions.md for why (this is a fallback path, not a streaming
 * service, and "instant start" would need segment-by-segment muxing this project doesn't need).
 */
export async function ensureHlsTranscode(absolutePath: string): Promise<string> {
  const st = await stat(absolutePath);
  const key = cacheKeyFor(absolutePath, st.mtimeMs, st.size);
  const dir = path.join(CACHE_ROOT, key);

  if (existsSync(path.join(dir, "index.m3u8"))) return dir;

  const existingJob = inFlight.get(key);
  if (existingJob) return existingJob;

  const job = (async () => {
    mkdirSync(dir, { recursive: true });
    await runFfmpeg(absolutePath, dir);
    return dir;
  })().finally(() => inFlight.delete(key));

  inFlight.set(key, job);
  return job;
}
