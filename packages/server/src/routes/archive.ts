import { ArchiveCreateRequestSchema, ArchiveExtractRequestSchema } from "@webos-tide/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import {
  ArchiveError,
  createArchive,
  extractArchive,
  unzipAvailable,
  zipAvailable,
} from "../services/archive.js";
import { FsJailError, resolveSafePath } from "../services/fsJail.js";

function handleError(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof ArchiveError) return reply.code(err.status).send({ error: err.message });
  if (err instanceof FsJailError) return reply.code(400).send({ error: "invalid_path" });
  throw err;
}

/**
 * `zip`/`tar` are always shelled out to (no bundled archiving library) — `tar` is effectively
 * universal on Linux, `zip`/`unzip` might not be installed everywhere, so `.zip` support degrades
 * gracefully (`GET /api/archive/status` lets the client hide the option instead of offering a
 * format that'll 501) while `.tar.gz` always works.
 */
export function registerArchiveRoutes(app: FastifyInstance, fsRoot: string): void {
  app.get("/api/archive/status", async () => ({
    zip: await zipAvailable(),
    unzip: await unzipAvailable(),
  }));

  app.post("/api/archive/create", async (request, reply) => {
    const parsed = ArchiveCreateRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const dir = await resolveSafePath(fsRoot, parsed.data.dirPath);
      await createArchive(dir, [parsed.data.sourceName], parsed.data.destName, parsed.data.format);
      return { ok: true };
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.post("/api/archive/extract", async (request, reply) => {
    const parsed = ArchiveExtractRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const dir = await resolveSafePath(fsRoot, parsed.data.dirPath);
      const destRel = await extractArchive(dir, parsed.data.archiveName);
      const destPath = parsed.data.dirPath ? `${parsed.data.dirPath}/${destRel}` : destRel;
      return { destPath };
    } catch (err) {
      return handleError(err, reply);
    }
  });
}
