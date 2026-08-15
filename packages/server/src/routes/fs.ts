import { createWriteStream } from "node:fs";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  FsDeleteQuerySchema,
  FsMkdirRequestSchema,
  FsPathQuerySchema,
  FsRenameRequestSchema,
  FsSearchQuerySchema,
  FsUploadQuerySchema,
  FsWriteRequestSchema,
} from "@webos-tide/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import {
  FsError,
  deleteEntry,
  list,
  makeDir,
  openReadStream,
  readText,
  renameEntry,
  resolveWritablePath,
  search,
  statFile,
  writeText,
} from "../services/fsService.js";
import { mimeForExt } from "../util/mime.js";
import { parseRange } from "../util/range.js";

function handleFsError(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof FsError) return reply.code(err.status).send({ error: err.message });
  throw err;
}

function contentDisposition(type: "attachment" | "inline", filename: string): string {
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, "_");
  return `${type}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function registerFsRoutes(app: FastifyInstance, root: string): void {
  app.addContentTypeParser("application/octet-stream", (_req, payload, done) => {
    done(null, payload);
  });

  app.get("/api/fs/list", async (request, reply) => {
    const parsed = FsPathQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      return await list(root, parsed.data.path);
    } catch (err) {
      return handleFsError(err, reply);
    }
  });

  app.get("/api/fs/read", async (request, reply) => {
    const parsed = FsPathQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const text = await readText(root, parsed.data.path);
      return { text };
    } catch (err) {
      return handleFsError(err, reply);
    }
  });

  app.put("/api/fs/write", async (request, reply) => {
    const parsed = FsWriteRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      await writeText(root, parsed.data.path, parsed.data.text);
      return { ok: true };
    } catch (err) {
      return handleFsError(err, reply);
    }
  });

  app.post("/api/fs/mkdir", async (request, reply) => {
    const parsed = FsMkdirRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      await makeDir(root, parsed.data.path);
      return { ok: true };
    } catch (err) {
      return handleFsError(err, reply);
    }
  });

  app.post("/api/fs/rename", async (request, reply) => {
    const parsed = FsRenameRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      await renameEntry(root, parsed.data.from, parsed.data.to);
      return { ok: true };
    } catch (err) {
      return handleFsError(err, reply);
    }
  });

  app.delete("/api/fs/delete", async (request, reply) => {
    const parsed = FsDeleteQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      await deleteEntry(root, parsed.data.path);
      return { ok: true };
    } catch (err) {
      return handleFsError(err, reply);
    }
  });

  app.post("/api/fs/upload", async (request, reply) => {
    const parsed = FsUploadQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    let target: string;
    try {
      target = await resolveWritablePath(root, parsed.data.path);
    } catch (err) {
      return handleFsError(err, reply);
    }
    await pipeline(request.body as Readable, createWriteStream(target));
    return { ok: true };
  });

  app.get("/api/fs/search", async (request, reply) => {
    const parsed = FsSearchQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    const entries = await search(root, parsed.data.q);
    return { entries };
  });

  app.get("/api/fs/download", async (request, reply) => {
    const parsed = FsPathQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const st = await statFile(root, parsed.data.path);
      const filename = path.basename(parsed.data.path);
      reply.header("Accept-Ranges", "bytes");
      reply.header("Content-Type", mimeForExt(path.extname(filename)));
      reply.header("Content-Disposition", contentDisposition("attachment", filename));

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
