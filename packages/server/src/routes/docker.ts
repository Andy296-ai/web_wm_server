import type { FastifyInstance, FastifyReply } from "fastify";
import {
  DockerError,
  getContainerLogs,
  isDockerAvailable,
  listContainers,
  listImages,
  removeContainer,
  restartContainer,
  startContainer,
  stopContainer,
} from "../services/docker.js";

function handleDockerError(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof DockerError) return reply.code(err.status).send({ error: err.message });
  throw err;
}

/**
 * Only activates if the Docker socket happens to be reachable — no daemon setup, no bundled
 * Docker, nothing required by default. `GET /api/docker/status` lets the client decide whether
 * to even try the rest; every other route also degrades to a clean 503 on its own if Docker
 * isn't there (`DockerError`'s default), so there's no hard dependency on the client checking
 * status first.
 */
export function registerDockerRoutes(app: FastifyInstance, socketPath: string): void {
  app.get("/api/docker/status", async () => ({ available: await isDockerAvailable(socketPath) }));

  app.get("/api/docker/containers", async (_request, reply) => {
    try {
      return { containers: await listContainers(socketPath) };
    } catch (err) {
      return handleDockerError(err, reply);
    }
  });

  app.get("/api/docker/images", async (_request, reply) => {
    try {
      return { images: await listImages(socketPath) };
    } catch (err) {
      return handleDockerError(err, reply);
    }
  });

  app.get<{ Params: { id: string }; Querystring: { tail?: string } }>(
    "/api/docker/containers/:id/logs",
    async (request, reply) => {
      try {
        const tail = Number(request.query.tail ?? "200");
        const text = await getContainerLogs(
          socketPath,
          request.params.id,
          Number.isFinite(tail) ? tail : 200,
        );
        return { text };
      } catch (err) {
        return handleDockerError(err, reply);
      }
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/docker/containers/:id/start",
    async (request, reply) => {
      try {
        await startContainer(socketPath, request.params.id);
        return { ok: true };
      } catch (err) {
        return handleDockerError(err, reply);
      }
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/docker/containers/:id/stop",
    async (request, reply) => {
      try {
        await stopContainer(socketPath, request.params.id);
        return { ok: true };
      } catch (err) {
        return handleDockerError(err, reply);
      }
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/docker/containers/:id/restart",
    async (request, reply) => {
      try {
        await restartContainer(socketPath, request.params.id);
        return { ok: true };
      } catch (err) {
        return handleDockerError(err, reply);
      }
    },
  );

  app.delete<{ Params: { id: string } }>("/api/docker/containers/:id", async (request, reply) => {
    try {
      await removeContainer(socketPath, request.params.id);
      return { ok: true };
    } catch (err) {
      return handleDockerError(err, reply);
    }
  });
}
