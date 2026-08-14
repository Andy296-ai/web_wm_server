// @vitest-environment jsdom
import type { ServerWsMessage } from "@webos-tide/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWsClient } from "./client.js";

class FakeWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  sent: string[] = [];
  private listeners = new Map<string, Set<(event: unknown) => void>>();

  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.emit("close", {});
  }

  emit(type: string, event: unknown): void {
    this.listeners.get(type)?.forEach((l) => l(event));
  }

  simulateOpen(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.emit("open", {});
  }

  simulateMessage(msg: ServerWsMessage): void {
    this.emit("message", { data: JSON.stringify(msg) });
  }
}

function latest(): FakeWebSocket {
  const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  if (!ws) throw new Error("no FakeWebSocket instance created yet");
  return ws;
}

afterEach(() => {
  FakeWebSocket.instances = [];
  vi.useRealTimers();
});

describe("createWsClient", () => {
  it("connects immediately and reports status transitions", () => {
    const statuses: string[] = [];
    const client = createWsClient("ws://test/ws", {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    client.onStatusChange((s) => statuses.push(s));
    expect(client.getStatus()).toBe("connecting");

    latest().simulateOpen();
    expect(client.getStatus()).toBe("open");
    expect(statuses).toEqual(["open"]);
  });

  it("only sends once the socket is open, dropping messages sent too early", () => {
    const client = createWsClient("ws://test/ws", {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    client.send({ type: "pty:spawn", id: "a", cols: 80, rows: 24 });
    expect(latest().sent).toHaveLength(0);

    latest().simulateOpen();
    client.send({ type: "pty:spawn", id: "a", cols: 80, rows: 24 });
    expect(latest().sent).toHaveLength(1);
    expect(JSON.parse(latest().sent[0] as string)).toMatchObject({ type: "pty:spawn", id: "a" });
  });

  it("routes incoming messages to the subscriber matching their id, and no one else", () => {
    const client = createWsClient("ws://test/ws", {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    latest().simulateOpen();

    const gotA: ServerWsMessage[] = [];
    const gotB: ServerWsMessage[] = [];
    client.subscribe("a", (m) => gotA.push(m));
    client.subscribe("b", (m) => gotB.push(m));

    latest().simulateMessage({ type: "pty:data", id: "a", data: "hello" });
    expect(gotA).toHaveLength(1);
    expect(gotB).toHaveLength(0);
  });

  it("unsubscribe stops further delivery", () => {
    const client = createWsClient("ws://test/ws", {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    latest().simulateOpen();

    const got: ServerWsMessage[] = [];
    const unsubscribe = client.subscribe("a", (m) => got.push(m));
    latest().simulateMessage({ type: "pty:data", id: "a", data: "one" });
    unsubscribe();
    latest().simulateMessage({ type: "pty:data", id: "a", data: "two" });

    expect(got).toHaveLength(1);
  });

  it("ignores malformed / schema-invalid incoming payloads instead of throwing", () => {
    const client = createWsClient("ws://test/ws", {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    latest().simulateOpen();
    const got: ServerWsMessage[] = [];
    client.subscribe("a", (m) => got.push(m));

    expect(() => latest().emit("message", { data: "not json" })).not.toThrow();
    expect(() =>
      latest().emit("message", { data: JSON.stringify({ type: "pty:spawn" }) }),
    ).not.toThrow();
    expect(got).toHaveLength(0);
  });

  it("onMessage receives every incoming message, including id-less ones like sysmon:stats", () => {
    const client = createWsClient("ws://test/ws", {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    latest().simulateOpen();

    const got: ServerWsMessage[] = [];
    client.onMessage((m) => got.push(m));

    latest().simulateMessage({ type: "pty:data", id: "a", data: "hi" });
    latest().simulateMessage({
      type: "sysmon:stats",
      cpuPercent: 1,
      memTotalKb: 100,
      memUsedKb: 50,
      uptimeSec: 10,
      netRxBps: 0,
      netTxBps: 0,
      disks: [],
      processes: [],
    });

    expect(got).toHaveLength(2);
    expect(got[1]?.type).toBe("sysmon:stats");
  });

  it("onMessage unsubscribe stops further delivery", () => {
    const client = createWsClient("ws://test/ws", {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    latest().simulateOpen();

    const got: ServerWsMessage[] = [];
    const unsubscribe = client.onMessage((m) => got.push(m));
    latest().simulateMessage({ type: "pty:data", id: "a", data: "one" });
    unsubscribe();
    latest().simulateMessage({ type: "pty:data", id: "a", data: "two" });

    expect(got).toHaveLength(1);
  });

  it("reconnects with backoff after a close, and fires onStatusChange('open') again", () => {
    vi.useFakeTimers();
    const client = createWsClient("ws://test/ws", {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    latest().simulateOpen();
    expect(FakeWebSocket.instances).toHaveLength(1);

    const statuses: string[] = [];
    client.onStatusChange((s) => statuses.push(s));

    latest().close(); // simulate a drop
    expect(client.getStatus()).toBe("closed");

    vi.advanceTimersByTime(1000); // >= INITIAL_BACKOFF_MS
    expect(FakeWebSocket.instances).toHaveLength(2);

    latest().simulateOpen();
    expect(client.getStatus()).toBe("open");
    expect(statuses).toEqual(["closed", "connecting", "open"]);
  });
});
