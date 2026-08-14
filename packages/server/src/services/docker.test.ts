import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DockerError,
  demuxDockerLogStream,
  getContainerLogs,
  isDockerAvailable,
  listContainers,
  listImages,
  removeContainer,
  restartContainer,
  startContainer,
  stopContainer,
} from "./docker.js";

const SOCKET = "/var/run/docker.sock";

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

describe("isDockerAvailable", () => {
  it("returns false for a socket path that doesn't exist — no daemon there", async () => {
    expect(await isDockerAvailable("/tmp/definitely-not-a-real-docker.sock")).toBe(false);
  });

  it("matches whether the real Docker daemon is reachable on this machine", async () => {
    expect(await isDockerAvailable(SOCKET)).toBe(HAS_DOCKER);
  });
});

describe("demuxDockerLogStream", () => {
  it("strips the 8-byte frame headers and concatenates the payloads", () => {
    const frame = (streamType: number, text: string): Buffer => {
      const payload = Buffer.from(text, "utf8");
      const header = Buffer.alloc(8);
      header.writeUInt8(streamType, 0);
      header.writeUInt32BE(payload.length, 4);
      return Buffer.concat([header, payload]);
    };
    const buf = Buffer.concat([frame(1, "hello "), frame(2, "world\n")]);
    expect(demuxDockerLogStream(buf)).toBe("hello world\n");
  });

  it("stops cleanly on a truncated trailing frame instead of throwing", () => {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(100, 4); // claims 100 bytes but none follow
    expect(demuxDockerLogStream(header)).toBe("");
  });

  it("returns an empty string for an empty buffer", () => {
    expect(demuxDockerLogStream(Buffer.alloc(0))).toBe("");
  });
});

describeIfDocker("Docker service — against the real local daemon", () => {
  let containerId: string;

  beforeAll(() => {
    // A real, throwaway container — never touches anything the user already has running.
    // node:20-alpine is already pulled on this machine (used by the project's own build), so
    // this doesn't trigger a network pull.
    containerId = dockerCli(
      "create",
      "--name",
      `webos-tide-test-${Date.now()}`,
      "node:20-alpine",
      "sh",
      "-c",
      "echo hello-from-webos-tide-test && sleep 300",
    );
  });

  afterAll(() => {
    // Safety net in case the "removeContainer" test itself didn't run/failed — never leaves a
    // test container behind regardless of how the suite exits.
    try {
      dockerCli("rm", "-f", containerId);
    } catch {
      // already removed by the test itself — expected in the normal case
    }
  });

  it("lists the real container we just created", async () => {
    const containers = await listContainers(SOCKET);
    const found = containers.find((c) => c.id === containerId);
    expect(found).toBeDefined();
    expect(found?.state).toBe("created");
  });

  it("really starts the container and it shows up as running", async () => {
    await startContainer(SOCKET, containerId);
    const containers = await listContainers(SOCKET);
    const found = containers.find((c) => c.id === containerId);
    expect(found?.state).toBe("running");
  });

  it("fetches real, correctly demuxed stdout from the running container", async () => {
    // give the container a moment to actually write its echo'd line
    await new Promise((resolve) => setTimeout(resolve, 500));
    const logs = await getContainerLogs(SOCKET, containerId);
    expect(logs).toContain("hello-from-webos-tide-test");
    // a correctly-demuxed log has no raw multiplexing header bytes leaking into the text
    // eslint-disable-next-line no-control-regex
    expect(logs).not.toMatch(/[\x00-\x02]\x00\x00\x00/);
  });

  // restart/stop wait out Docker's default ~10s SIGTERM grace period before SIGKILL-ing a
  // container that doesn't exit on its own (this one's `sh -c "... && sleep 300"` doesn't
  // forward/handle SIGTERM promptly as PID 1) — needs more than vitest's 5s default test timeout.
  it("really restarts the container", async () => {
    await restartContainer(SOCKET, containerId);
    const containers = await listContainers(SOCKET);
    expect(containers.find((c) => c.id === containerId)?.state).toBe("running");
  }, 20_000);

  it("really stops the container", async () => {
    await stopContainer(SOCKET, containerId);
    const containers = await listContainers(SOCKET);
    expect(containers.find((c) => c.id === containerId)?.state).toBe("exited");
  }, 20_000);

  it("really removes the now-stopped container, and it's gone from the list", async () => {
    await removeContainer(SOCKET, containerId);
    const containers = await listContainers(SOCKET);
    expect(containers.find((c) => c.id === containerId)).toBeUndefined();
  });

  it("lists real images, including the node:20-alpine one this test used", async () => {
    const images = await listImages(SOCKET);
    expect(images.length).toBeGreaterThan(0);
    expect(images.some((img) => img.tags.some((t) => t.includes("node")))).toBe(true);
  });

  it("throws a 404 DockerError for a lifecycle action on a nonexistent container", async () => {
    await expect(
      startContainer(SOCKET, "0000000000000000000000000000000000000000000000000000000000000000"),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("rejects an id that isn't a plausible container id before ever touching the socket", async () => {
    await expect(startContainer(SOCKET, "; rm -rf /")).rejects.toBeInstanceOf(DockerError);
  });
});
