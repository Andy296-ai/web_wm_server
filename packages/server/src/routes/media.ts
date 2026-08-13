import path from "node:path";
import type { FastifyInstance, FastifyReply } from "fastify";
import { FsError, openReadStream, statFile } from "../services/fsService.js";
import { mimeForExt } from "../util/mime.js";
import { parseRange } from "../util/range.js";

function handleFsError(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof FsError) return reply.code(err.status).send({ error: err.message });
  throw err;
}

/** Inline streaming for <audio>/<video>/<img> src — unlike /api/fs/download, this never sets
 * Content-Disposition: attachment, so the browser plays/renders it in place. */
export function registerMediaRoutes(app: FastifyInstance, root: string): void {
  app.get("/api/media/*", async (request, reply) => {
    const relPath = (request.params as { "*": string })["*"];
    try {
      const st = await statFile(root, relPath);
      reply.header("Accept-Ranges", "bytes");
      reply.header("Content-Type", mimeForExt(path.extname(relPath)));

      const range = parseRange(request.headers.range, st.size);
      if (range) {
        reply.code(206);
        reply.header("Content-Range", `bytes ${range.start}-${range.end}/${st.size}`);
        reply.header("Content-Length", range.end - range.start + 1);
        return reply.send(openReadStream(st.absolutePath, range.start, range.end));
      }
      reply.header("Content-Length", st.size);
      return reply.send(openReadStream(st.absolutePath));
    } catch (err) {
      return handleFsError(err, reply);
    }
  });
}
