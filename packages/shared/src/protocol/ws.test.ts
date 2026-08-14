import { describe, expect, it } from "vitest";
import { ClientWsMessageSchema, ServerWsMessageSchema } from "./ws.js";

describe("ClientWsMessageSchema", () => {
  it("accepts every client message shape", () => {
    expect(
      ClientWsMessageSchema.safeParse({ type: "pty:spawn", id: "a", cols: 80, rows: 24 }).success,
    ).toBe(true);
    expect(
      ClientWsMessageSchema.safeParse({ type: "pty:attach", id: "a", cols: 80, rows: 24 }).success,
    ).toBe(true);
    expect(
      ClientWsMessageSchema.safeParse({ type: "pty:data", id: "a", data: "ls\n" }).success,
    ).toBe(true);
    expect(
      ClientWsMessageSchema.safeParse({ type: "pty:resize", id: "a", cols: 100, rows: 30 }).success,
    ).toBe(true);
    expect(ClientWsMessageSchema.safeParse({ type: "pty:kill", id: "a" }).success).toBe(true);
  });

  it("rejects unknown message types and missing fields", () => {
    expect(ClientWsMessageSchema.safeParse({ type: "pty:teleport", id: "a" }).success).toBe(false);
    expect(ClientWsMessageSchema.safeParse({ type: "pty:spawn", id: "a", cols: 80 }).success).toBe(
      false,
    );
    expect(
      ClientWsMessageSchema.safeParse({ type: "pty:spawn", id: "", cols: 80, rows: 24 }).success,
    ).toBe(false);
  });

  it("rejects non-positive cols/rows", () => {
    expect(
      ClientWsMessageSchema.safeParse({ type: "pty:resize", id: "a", cols: 0, rows: 24 }).success,
    ).toBe(false);
  });

  it("is not fooled by a server-only message type", () => {
    expect(ClientWsMessageSchema.safeParse({ type: "pty:exit", id: "a" }).success).toBe(false);
  });
});

describe("ServerWsMessageSchema", () => {
  it("accepts pty:data and pty:exit", () => {
    expect(ServerWsMessageSchema.safeParse({ type: "pty:data", id: "a", data: "hi" }).success).toBe(
      true,
    );
    expect(ServerWsMessageSchema.safeParse({ type: "pty:exit", id: "a" }).success).toBe(true);
    expect(
      ServerWsMessageSchema.safeParse({ type: "pty:exit", id: "a", exitCode: 0, signal: 0 })
        .success,
    ).toBe(true);
  });

  it("rejects client-only message types", () => {
    expect(
      ServerWsMessageSchema.safeParse({ type: "pty:spawn", id: "a", cols: 80, rows: 24 }).success,
    ).toBe(false);
  });
});

describe("sysmon messages", () => {
  it("accepts subscribe/unsubscribe/kill on the client side", () => {
    expect(ClientWsMessageSchema.safeParse({ type: "sysmon:subscribe" }).success).toBe(true);
    expect(ClientWsMessageSchema.safeParse({ type: "sysmon:unsubscribe" }).success).toBe(true);
    expect(ClientWsMessageSchema.safeParse({ type: "sysmon:kill", pid: 123 }).success).toBe(true);
  });

  it("rejects a non-positive pid", () => {
    expect(ClientWsMessageSchema.safeParse({ type: "sysmon:kill", pid: 0 }).success).toBe(false);
    expect(ClientWsMessageSchema.safeParse({ type: "sysmon:kill", pid: -1 }).success).toBe(false);
  });

  it("accepts a full stats snapshot on the server side", () => {
    const msg = {
      type: "sysmon:stats",
      cpuPercent: 12.5,
      memTotalKb: 8_000_000,
      memUsedKb: 4_000_000,
      uptimeSec: 12345,
      netRxBps: 1024,
      netTxBps: 512,
      disks: [{ mount: "/", totalKb: 100_000_000, usedKb: 40_000_000 }],
      processes: [
        { pid: 1, name: "init", cpuPercent: 0.1, memKb: 1000, ownedByCurrentUser: false },
      ],
    };
    expect(ServerWsMessageSchema.safeParse(msg).success).toBe(true);
  });

  it("accepts a kill result, with or without an error", () => {
    expect(
      ServerWsMessageSchema.safeParse({ type: "sysmon:killResult", pid: 1, ok: true }).success,
    ).toBe(true);
    expect(
      ServerWsMessageSchema.safeParse({
        type: "sysmon:killResult",
        pid: 1,
        ok: false,
        error: "not owned by you",
      }).success,
    ).toBe(true);
  });
});

describe("logtail messages", () => {
  it("accepts start/stop on the client side", () => {
    expect(
      ClientWsMessageSchema.safeParse({ type: "logtail:start", id: "a", path: "log.txt" }).success,
    ).toBe(true);
    expect(ClientWsMessageSchema.safeParse({ type: "logtail:stop", id: "a" }).success).toBe(true);
  });

  it("accepts data/end on the server side, end with or without an error", () => {
    expect(
      ServerWsMessageSchema.safeParse({ type: "logtail:data", id: "a", data: "line\n" }).success,
    ).toBe(true);
    expect(ServerWsMessageSchema.safeParse({ type: "logtail:end", id: "a" }).success).toBe(true);
    expect(
      ServerWsMessageSchema.safeParse({ type: "logtail:end", id: "a", error: "not found" }).success,
    ).toBe(true);
  });
});
