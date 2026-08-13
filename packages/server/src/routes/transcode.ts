import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { TranscodePlaylistQuerySchema, TranscodeSegmentQuerySchema } from "@webos-tide/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { FsJailError, resolveSafePath } from "../services/fsJail.js";
import {
  ensureHlsTranscode,
  isValidSegmentName,
  TranscodeError,
} from "../services/transcodeService.js";

function isNotFound(err: unknown): boolean {
  return err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT";
}

function handleError(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof TranscodeError) return reply.code(err.status).send({ error: err.message });
  if (err instanceof FsJailError) return reply.code(400).send({ error: err.message });
  if (isNotFound(err)) return reply.code(404).send({ error: "not found" });
  throw err;
}

/**
 * Fallback path for containers/codecs the browser's native <audio>/<video> can't play directly
 * (SPEC: TRANSCODE=1). The client tries native playback first and only reaches these routes on
 * a playback error — see apps/MediaPlayer.tsx. Registered unconditionally so a disabled server
 * still answers with a clear 501 instead of the client hanging on a route that doesn't exist.
 */
export function registerTranscodeRoutes(
  app: FastifyInstance,
  root: string,
  enabled: boolean,
): void {
  app.get("/api/transcode/playlist.m3u8", async (request, reply) => {
    if (!enabled) return reply.code(501).send({ error: "TRANSCODE disabled" });
    const parsed = TranscodePlaylistQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const absolutePath = await resolveSafePath(root, parsed.data.path);
      const dir = await ensureHlsTranscode(absolutePath);
      const raw = await readFile(path.join(dir, "index.m3u8"), "utf8");
      const relPathParam = encodeURIComponent(parsed.data.path);
      // HLS segment URIs are relative to the playlist's own URL by spec; this playlist is
      // served from a query-param route (no natural directory to resolve against), so segment
      // lines are rewritten to absolute URLs instead.
      const rewritten = raw.replace(
        /^(seg\d{3}\.ts)$/gm,
        (seg) => `/api/transcode/segment.ts?path=${relPathParam}&seg=${seg}`,
      );
      reply.header("Content-Type", "application/vnd.apple.mpegurl");
      return reply.send(rewritten);
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.get("/api/transcode/segment.ts", async (request, reply) => {
    if (!enabled) return reply.code(501).send({ error: "TRANSCODE disabled" });
    const parsed = TranscodeSegmentQuerySchema.safeParse(request.query);
    if (!parsed.success || !isValidSegmentName(parsed.data.seg)) {
      return reply.code(400).send({ error: "invalid_request" });
    }
    try {
      const absolutePath = await resolveSafePath(root, parsed.data.path);
      const dir = await ensureHlsTranscode(absolutePath);
      reply.header("Content-Type", "video/mp2t");
      return reply.send(createReadStream(path.join(dir, parsed.data.seg)));
    } catch (err) {
      return handleError(err, reply);
    }
  });
}
