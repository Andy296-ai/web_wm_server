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
