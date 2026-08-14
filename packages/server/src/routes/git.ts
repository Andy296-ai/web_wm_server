import {
  GitCommitRequestSchema,
  GitDiffQuerySchema,
  GitFileActionRequestSchema,
  GitPathQuerySchema,
  GitPushRequestSchema,
} from "@webos-tide/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { resolveSafePath, FsJailError } from "../services/fsJail.js";
import {
  GitError,
  gitCommit,
  gitDiff,
  gitLog,
  gitPush,
  gitStage,
  gitStatus,
  gitUnstage,
  isGitRepo,
} from "../services/git.js";

function handleError(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof GitError) return reply.code(err.status).send({ error: err.message });
  if (err instanceof FsJailError) return reply.code(400).send({ error: "invalid_path" });
  throw err;
}

/** `path` is always relative to the FS jail root (WEBSOS_ROOT), resolved+validated through the
 * same `resolveSafePath` guard as /api/fs — a git client is still a filesystem client, and every
 * path it's pointed at has to stay inside the jail exactly like every other one. */
export function registerGitRoutes(app: FastifyInstance, fsRoot: string): void {
  async function resolveRepoDir(relPath: string): Promise<string> {
    return resolveSafePath(fsRoot, relPath);
  }

  app.get("/api/git/status", async (request, reply) => {
    const parsed = GitPathQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const dir = await resolveRepoDir(parsed.data.path);
      if (!(await isGitRepo(dir))) {
        return { isRepo: false, branch: "", staged: [], unstaged: [], untracked: [] };
      }
      const status = await gitStatus(dir);
      return { isRepo: true, ...status };
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.get("/api/git/diff", async (request, reply) => {
    const parsed = GitDiffQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const dir = await resolveRepoDir(parsed.data.path);
      const diff = await gitDiff(dir, parsed.data.file, parsed.data.staged);
      return { diff };
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.post("/api/git/stage", async (request, reply) => {
    const parsed = GitFileActionRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const dir = await resolveRepoDir(parsed.data.path);
      await gitStage(dir, parsed.data.file);
      return { ok: true };
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.post("/api/git/unstage", async (request, reply) => {
    const parsed = GitFileActionRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const dir = await resolveRepoDir(parsed.data.path);
      await gitUnstage(dir, parsed.data.file);
      return { ok: true };
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.post("/api/git/commit", async (request, reply) => {
    const parsed = GitCommitRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const dir = await resolveRepoDir(parsed.data.path);
      await gitCommit(dir, parsed.data.message);
      return { ok: true };
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.get("/api/git/log", async (request, reply) => {
    const parsed = GitPathQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const dir = await resolveRepoDir(parsed.data.path);
      const entries = await gitLog(dir);
      return { entries };
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.post("/api/git/push", async (request, reply) => {
    const parsed = GitPushRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      const dir = await resolveRepoDir(parsed.data.path);
      return await gitPush(dir);
    } catch (err) {
      return handleError(err, reply);
    }
  });
}
