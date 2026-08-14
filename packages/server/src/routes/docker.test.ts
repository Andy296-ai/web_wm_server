import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

function dockerCli(...args: string[]): string {
  return execFileSync("docker", args, { encoding: "utf8" }).trim();
}

function dockerAvailableOnHost(): boolean {
  try {
    dockerCli("version", "--format", "{{.Server.Version}}");
    return true;
  } catch {
    return false;
  }
}

const HAS_DOCKER = dockerAvailableOnHost();
const describeIfDocker = HAS_DOCKER ? describe : describe.skip;

async function loginCookie(app: Awaited<ReturnType<typeof buildTestApp>>["app"]): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((res.headers["set-cookie"] as string) ?? "");
}

describe("/api/docker — auth", () => {
  it("requires a session for every docker route", async () => {
    const { app } = await buildTestApp();
    const status = await app.inject({ method: "GET", url: "/api/docker/status" });
    expect(status.statusCode).toBe(401);
    const containers = await app.inject({ method: "GET", url: "/api/docker/containers" });
    expect(containers.statusCode).toBe(401);
    await app.close();
  });
});

describe("/api/docker/status", () => {
  it("reports unavailable for a socket path with no daemon there", async () => {
    const { app } = await buildTestApp({ DOCKER_SOCKET: "/tmp/definitely-not-a-real-docker.sock" });
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/docker/status",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ available: false });
    await app.close();
  });

  it("matches the real Docker daemon's reachability on this machine", async () => {
    const { app } = await buildTestApp();
    const cookie = await loginCookie(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/docker/status",
      headers: { cookie },
    });
    expect(res.json()).toEqual({ available: HAS_DOCKER });
    await app.close();
  });
});

describeIfDocker("/api/docker — real container lifecycle over HTTP", () => {
  let containerId: string;
  let app: Awaited<ReturnType<typeof buildTestApp>>["app"];
  let cookie: string;

  beforeAll(async () => {
    containerId = dockerCli(
      "create",
      "--name",
      `webos-tide-route-test-${Date.now()}`,
      "node:20-alpine",
      "sh",
      "-c",
      "echo hello-from-route-test && sleep 300",
    );
    ({ app } = await buildTestApp());
    cookie = await loginCookie(app);
  });

  afterAll(async () => {
    try {
      dockerCli("rm", "-f", containerId);
    } catch {
      // already removed by the test itself
    }
    await app.close();
  });

  it("lists the real container via GET /api/docker/containers", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/docker/containers",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { containers: Array<{ id: string; state: string }> };
    expect(body.containers.some((c) => c.id === containerId)).toBe(true);
  });

  it("starts, fetches logs from, then stops the real container over HTTP", async () => {
    const start = await app.inject({
      method: "POST",
      url: `/api/docker/containers/${containerId}/start`,
      headers: { cookie },
    });
    expect(start.statusCode).toBe(200);

    await new Promise((resolve) => setTimeout(resolve, 500));

    const logs = await app.inject({
      method: "GET",
      url: `/api/docker/containers/${containerId}/logs`,
      headers: { cookie },
    });
    expect(logs.statusCode).toBe(200);
    expect((logs.json() as { text: string }).text).toContain("hello-from-route-test");

    const stop = await app.inject({
      method: "POST",
      url: `/api/docker/containers/${containerId}/stop`,
      headers: { cookie },
    });
    expect(stop.statusCode).toBe(200);
  }, 20_000);

  it("removes the now-stopped container via DELETE", async () => {
    const res = await app.inject({
      method: "DELETE",
      url: `/api/docker/containers/${containerId}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);

    const list = await app.inject({
      method: "GET",
      url: "/api/docker/containers",
      headers: { cookie },
    });
    const body = list.json() as { containers: Array<{ id: string }> };
    expect(body.containers.some((c) => c.id === containerId)).toBe(false);
  });

  it("returns 404 with a clear error for an action on a nonexistent container", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/docker/containers/doesnotexist12345/start",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toHaveProperty("error");
  });

  it("lists real images", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/docker/images",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { images: unknown[] };
    expect(body.images.length).toBeGreaterThan(0);
  });
});
