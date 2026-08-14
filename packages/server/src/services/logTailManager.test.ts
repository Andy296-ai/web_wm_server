import type { ServerWsMessage } from "@webos-tide/shared";
import { mkdtempSync, writeFileSync, appendFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createLogTailManager,
  type LogTailManager,
  type OutgoingSocket,
} from "./logTailManager.js";

function fakeSocket(): { socket: OutgoingSocket; messages: ServerWsMessage[] } {
  const messages: ServerWsMessage[] = [];
  return {
    socket: {
      readyState: 1,
      send: (data: string) => messages.push(JSON.parse(data) as ServerWsMessage),
    },
    messages,
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function dataText(messages: ServerWsMessage[]): string {
  return messages
    .filter(
      (m): m is Extract<ServerWsMessage, { type: "logtail:data" }> => m.type === "logtail:data",
    )
    .map((m) => m.data)
    .join("");
}

function tmpLogFile(initial = ""): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-logtail-test-"));
  const file = path.join(dir, "app.log");
  writeFileSync(file, initial);
  return file;
}

let manager: LogTailManager | undefined;

afterEach(() => {
  manager?.dispose();
  manager = undefined;
});

describe("createLogTailManager (real tail -f)", () => {
  it("streams a real file's existing content on start", async () => {
    const file = tmpLogFile("line one\nline two\n");
    manager = createLogTailManager();
    const { socket, messages } = fakeSocket();

    manager.start("a", file, socket);
    await waitFor(() => dataText(messages).includes("line two"));
    expect(dataText(messages)).toContain("line one");
  });

  it("streams real lines appended to the file after start, live", async () => {
    const file = tmpLogFile("initial\n");
    manager = createLogTailManager();
    const { socket, messages } = fakeSocket();

    manager.start("a", file, socket);
    await waitFor(() => dataText(messages).includes("initial"));

    appendFileSync(file, "appended later\n");
    await waitFor(() => dataText(messages).includes("appended later"));
  });

  it("supports two independent sessions tailing different real files at once", async () => {
    const fileA = tmpLogFile("from a\n");
    const fileB = tmpLogFile("from b\n");
    manager = createLogTailManager();
    const a = fakeSocket();
    const b = fakeSocket();

    manager.start("a", fileA, a.socket);
    manager.start("b", fileB, b.socket);

    await waitFor(() => dataText(a.messages).includes("from a"));
    await waitFor(() => dataText(b.messages).includes("from b"));
    expect(dataText(a.messages)).not.toContain("from b");
    expect(dataText(b.messages)).not.toContain("from a");
  });

  it("sends logtail:end with a real error for a file that doesn't exist", async () => {
    manager = createLogTailManager();
    const { socket, messages } = fakeSocket();

    manager.start("a", "/tmp/webos-tide-definitely-missing-xyz.log", socket);
    await waitFor(() => messages.some((m) => m.type === "logtail:end"));

    const end = messages.find((m) => m.type === "logtail:end");
    expect(end?.type === "logtail:end" && end.error).toBeTruthy();
  });

  it("stop() really kills the tail process — no more data after stopping", async () => {
    const file = tmpLogFile("before stop\n");
    manager = createLogTailManager();
    const { socket, messages } = fakeSocket();

    manager.start("a", file, socket);
    await waitFor(() => dataText(messages).includes("before stop"));

    manager.stop("a");
    expect(manager.has("a")).toBe(false);

    const countAtStop = messages.length;
    appendFileSync(file, "after stop\n");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(messages.length).toBe(countAtStop);
  });

  it("detachSocket stops every session tied to that socket", async () => {
    const fileA = tmpLogFile("a\n");
    const fileB = tmpLogFile("b\n");
    manager = createLogTailManager();
    const { socket, messages } = fakeSocket();

    manager.start("a", fileA, socket);
    manager.start("b", fileB, socket);
    await waitFor(() => manager!.has("a") && manager!.has("b"));

    manager.detachSocket(socket);
    expect(manager.has("a")).toBe(false);
    expect(manager.has("b")).toBe(false);
    void messages; // sessions stopped; message log no longer relevant
  });
});
