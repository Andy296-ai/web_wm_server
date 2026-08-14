// @vitest-environment jsdom
import type { ClientWsMessage, ServerWsMessage } from "@webos-tide/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

type MessageListener = (msg: ServerWsMessage) => void;
type StatusListener = (status: "connecting" | "open" | "closed") => void;

const fakeClient = {
  sent: [] as ClientWsMessage[],
  status: "open" as "connecting" | "open" | "closed",
  messageListeners: new Set<MessageListener>(),
  statusListeners: new Set<StatusListener>(),
  send(msg: ClientWsMessage) {
    fakeClient.sent.push(msg);
  },
  onMessage(listener: MessageListener) {
    fakeClient.messageListeners.add(listener);
    return () => fakeClient.messageListeners.delete(listener);
  },
  onStatusChange(listener: StatusListener) {
    fakeClient.statusListeners.add(listener);
    return () => fakeClient.statusListeners.delete(listener);
  },
  getStatus: () => fakeClient.status,
  subscribe: () => () => {},
  emitMessage(msg: ServerWsMessage) {
    fakeClient.messageListeners.forEach((l) => l(msg));
  },
};

vi.mock("../ws/client.js", () => ({ getWsClient: () => fakeClient }));

const STATS: ServerWsMessage = {
  type: "sysmon:stats",
  cpuPercent: 12,
  memTotalKb: 1000,
  memUsedKb: 400,
  uptimeSec: 99,
  netRxBps: 10,
  netTxBps: 5,
  disks: [{ mount: "/", totalKb: 100, usedKb: 40 }],
  processes: [{ pid: 1, name: "init", cpuPercent: 0, memKb: 10, ownedByCurrentUser: false }],
};

beforeEach(() => {
  vi.resetModules();
  fakeClient.sent = [];
  fakeClient.status = "open";
  fakeClient.messageListeners.clear();
  fakeClient.statusListeners.clear();
});

describe("sysmonStore", () => {
  it("sends sysmon:subscribe on the first acquire, once", async () => {
    const { sysmonStore } = await import("./sysmonStore.js");
    const release1 = sysmonStore.acquire();
    const release2 = sysmonStore.acquire();

    const subscribes = fakeClient.sent.filter((m) => m.type === "sysmon:subscribe");
    expect(subscribes).toHaveLength(1);

    release1();
    release2();
  });

  it("only sends sysmon:unsubscribe once every acquirer has released", async () => {
    const { sysmonStore } = await import("./sysmonStore.js");
    const release1 = sysmonStore.acquire();
    const release2 = sysmonStore.acquire();

    release1();
    expect(fakeClient.sent.some((m) => m.type === "sysmon:unsubscribe")).toBe(false);

    release2();
    expect(fakeClient.sent.some((m) => m.type === "sysmon:unsubscribe")).toBe(true);
  });

  it("updates the snapshot from an incoming sysmon:stats message", async () => {
    const { sysmonStore } = await import("./sysmonStore.js");
    const release = sysmonStore.acquire();

    fakeClient.emitMessage(STATS);

    const snapshot = sysmonStore.getSnapshot();
    expect(snapshot.connected).toBe(true);
    expect(snapshot.cpuPercent).toBe(12);
    expect(snapshot.processes).toHaveLength(1);
    expect(snapshot.disks[0]).toEqual({ mount: "/", totalKb: 100, usedKb: 40 });

    release();
  });

  it("ignores non-sysmon messages", async () => {
    const { sysmonStore } = await import("./sysmonStore.js");
    const release = sysmonStore.acquire();

    fakeClient.emitMessage({ type: "pty:data", id: "a", data: "hi" });
    expect(sysmonStore.getSnapshot().connected).toBe(false);

    release();
  });

  it("resets to the initial state once torn down", async () => {
    const { sysmonStore } = await import("./sysmonStore.js");
    const release = sysmonStore.acquire();
    fakeClient.emitMessage(STATS);
    expect(sysmonStore.getSnapshot().connected).toBe(true);

    release();
    expect(sysmonStore.getSnapshot().connected).toBe(false);
    expect(sysmonStore.getSnapshot().processes).toEqual([]);
  });

  it("killProcess sends a sysmon:kill with the given pid", async () => {
    const { sysmonStore } = await import("./sysmonStore.js");
    sysmonStore.killProcess(4242);
    expect(fakeClient.sent).toContainEqual({ type: "sysmon:kill", pid: 4242 });
  });
});
