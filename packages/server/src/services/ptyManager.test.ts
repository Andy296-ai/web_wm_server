import type { ServerWsMessage } from "@webos-tide/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createPtyManager, type OutgoingSocket, type PtyManager } from "./ptyManager.js";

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
    .filter((m): m is Extract<ServerWsMessage, { type: "pty:data" }> => m.type === "pty:data")
    .map((m) => m.data)
    .join("");
}

let manager: PtyManager | undefined;

afterEach(() => {
  manager?.dispose();
  manager = undefined;
});

describe("createPtyManager (real bash PTY)", () => {
  it("spawns a shell and streams command output back over the socket", async () => {
    manager = createPtyManager({ shell: "bash" });
    const { socket, messages } = fakeSocket();

    manager.spawn("t1", 80, 24, socket);
    manager.write("t1", "echo hello-from-pty\r");

    await waitFor(() => dataText(messages).includes("hello-from-pty"));
    expect(manager.has("t1")).toBe(true);
  });

  it("resizes the real PTY (stty size reflects the new dimensions)", async () => {
    manager = createPtyManager({ shell: "bash" });
    const { socket, messages } = fakeSocket();

    manager.spawn("t2", 80, 24, socket);
    manager.write("t2", "stty size\r");
    await waitFor(() => /24 80/.test(dataText(messages)));

    manager.resize("t2", 120, 40);
    manager.write("t2", "stty size\r");
    await waitFor(() => /40 120/.test(dataText(messages)));
  });

  it("sends pty:exit and forgets the session once the process is killed", async () => {
    manager = createPtyManager({ shell: "bash" });
    const { socket, messages } = fakeSocket();

    manager.spawn("t3", 80, 24, socket);
    await waitFor(() => manager!.has("t3"));

    manager.kill("t3");

    await waitFor(() => messages.some((m) => m.type === "pty:exit" && m.id === "t3"));
    expect(manager.has("t3")).toBe(false);
  });

  it("buffers output while detached and replays it on attach", async () => {
    manager = createPtyManager({ shell: "bash" });
    const first = fakeSocket();

    manager.spawn("t4", 80, 24, first.socket);
    await waitFor(() => dataText(first.messages).length > 0); // shell prompt/banner

    manager.detachSocket(first.socket);
    manager.write("t4", "echo while-detached\r");
    // give the real shell a moment to actually produce the output into the backlog
    await new Promise((resolve) => setTimeout(resolve, 300));

    const second = fakeSocket();
    const reattached = manager.attach("t4", 80, 24, second.socket);
    expect(reattached).toBe(true);

    await waitFor(() => dataText(second.messages).includes("while-detached"));
    // must not have gone to the old (detached) socket
    expect(dataText(first.messages)).not.toContain("while-detached");
  });

  it("attach returns false for an unknown session id", () => {
    manager = createPtyManager({ shell: "bash" });
    const { socket } = fakeSocket();
    expect(manager.attach("nonexistent", 80, 24, socket)).toBe(false);
  });

  it("reaps a session that stays detached past the idle timeout", async () => {
    manager = createPtyManager({ shell: "bash", idleReapMs: 50 });
    const { socket } = fakeSocket();

    manager.spawn("t5", 80, 24, socket);
    await waitFor(() => manager!.has("t5"));

    manager.detachSocket(socket);
    await waitFor(() => !manager!.has("t5"), 2000);
  });

  it("treats a duplicate spawn for a live id as a re-attach instead of a second process", async () => {
    manager = createPtyManager({ shell: "bash" });
    const first = fakeSocket();
    manager.spawn("t6", 80, 24, first.socket);
    await waitFor(() => manager!.has("t6"));

    const second = fakeSocket();
    manager.spawn("t6", 100, 30, second.socket);

    manager.write("t6", "echo one-process-only\r");
    await waitFor(() => dataText(second.messages).includes("one-process-only"));
  });
});
