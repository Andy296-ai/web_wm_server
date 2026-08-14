import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { TEST_PASSWORD, buildTestApp, extractCookiePair } from "../test/helpers.js";

type TestApp = Awaited<ReturnType<typeof buildTestApp>>["app"];

async function listen(app: TestApp): Promise<number> {
  await app.listen({ port: 0, host: "127.0.0.1" });
  const address = app.server.address();
  if (!address || typeof address === "string") throw new Error("expected AddressInfo");
  return address.port;
}

async function loginCookie(app: TestApp): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { password: TEST_PASSWORD },
  });
  return extractCookiePair((res.headers["set-cookie"] as string) ?? "");
}

function connect(port: number, cookie?: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: cookie ? { cookie } : {},
    });
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
    ws.once("unexpected-response", (_req, res) => {
      reject(Object.assign(new Error("unexpected-response"), { statusCode: res.statusCode }));
    });
  });
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

let openApp: TestApp | undefined;
let openSockets: WebSocket[] = [];

afterEach(async () => {
  for (const ws of openSockets) ws.close();
  openSockets = [];
  if (openApp) await openApp.close();
  openApp = undefined;
});

describe("/ws", () => {
  it("accepts the upgrade but immediately closes an unauthenticated connection", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const port = await listen(app);

    const ws = await connect(port);
    openSockets.push(ws);

    const closeCode = await new Promise<number>((resolve) => {
      ws.once("close", (code) => resolve(code));
    });
    expect(closeCode).toBe(4401);
  });

  it("spawns a real shell over the wire and streams command output back", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    let buffer = "";
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; data?: string };
      if (msg.type === "pty:data" && msg.data) buffer += msg.data;
    });

    ws.send(JSON.stringify({ type: "pty:spawn", id: "wire-1", cols: 80, rows: 24 }));
    await waitFor(() => buffer.length > 0);

    ws.send(JSON.stringify({ type: "pty:data", id: "wire-1", data: "echo over-the-wire\r" }));
    await waitFor(() => buffer.includes("over-the-wire"));
  });

  it("propagates pty:resize to a real stty size change", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    let buffer = "";
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; data?: string };
      if (msg.type === "pty:data" && msg.data) buffer += msg.data;
    });

    ws.send(JSON.stringify({ type: "pty:spawn", id: "wire-2", cols: 80, rows: 24 }));
    await waitFor(() => buffer.length > 0);

    ws.send(JSON.stringify({ type: "pty:resize", id: "wire-2", cols: 120, rows: 40 }));
    ws.send(JSON.stringify({ type: "pty:data", id: "wire-2", data: "stty size\r" }));
    await waitFor(() => /40 120/.test(buffer));
  });

  it("ignores malformed messages instead of crashing the connection", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    let buffer = "";
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; data?: string };
      if (msg.type === "pty:data" && msg.data) buffer += msg.data;
    });

    ws.send("not json");
    ws.send(JSON.stringify({ type: "pty:unknown", id: "x" }));

    ws.send(JSON.stringify({ type: "pty:spawn", id: "wire-3", cols: 80, rows: 24 }));
    await waitFor(() => buffer.length > 0);
  });

  it("starts the shell in the jail-relative cwd given to pty:spawn", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    mkdirSync(path.join(fsRoot, "projectdir"));
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    let buffer = "";
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; data?: string };
      if (msg.type === "pty:data" && msg.data) buffer += msg.data;
    });

    ws.send(
      JSON.stringify({ type: "pty:spawn", id: "wire-cwd", cols: 80, rows: 24, cwd: "projectdir" }),
    );
    await waitFor(() => buffer.length > 0);

    ws.send(JSON.stringify({ type: "pty:data", id: "wire-cwd", data: "pwd\r" }));
    await waitFor(() => buffer.includes(realpathSync(path.join(fsRoot, "projectdir"))));
  });

  it("starts the shell at the jail root itself when cwd is the empty string", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    let buffer = "";
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; data?: string };
      if (msg.type === "pty:data" && msg.data) buffer += msg.data;
    });

    ws.send(
      JSON.stringify({ type: "pty:spawn", id: "wire-cwd-root", cols: 80, rows: 24, cwd: "" }),
    );
    await waitFor(() => buffer.length > 0);

    ws.send(JSON.stringify({ type: "pty:data", id: "wire-cwd-root", data: "pwd\r" }));
    await waitFor(() => buffer.includes(realpathSync(fsRoot)));
  });

  it("streams real sysmon:stats snapshots after subscribing", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    const stats: unknown[] = [];
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string };
      if (msg.type === "sysmon:stats") stats.push(msg);
    });

    ws.send(JSON.stringify({ type: "sysmon:subscribe" }));
    await waitFor(() => stats.length > 0);

    const snapshot = stats[0] as { memTotalKb: number; processes: unknown[] };
    expect(snapshot.memTotalKb).toBeGreaterThan(0);
    expect(Array.isArray(snapshot.processes)).toBe(true);
  });

  it("really kills a real child process the server owns via sysmon:kill", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    const child = spawn("sleep", ["30"]);
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", () => resolve());
      child.once("error", reject);
    });

    // Attached BEFORE sending the kill — the real SIGTERM can land and fire "exit" faster than
    // this test gets around to awaiting killResult, and ChildProcess doesn't replay missed
    // events to a listener attached after the fact.
    const exitPromise = new Promise<{ signal: string | null }>((resolve) => {
      child.once("exit", (_code, signal) => resolve({ signal }));
    });

    let killResult: { ok: boolean; pid: number } | undefined;
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; ok?: boolean; pid?: number };
      if (msg.type === "sysmon:killResult") killResult = msg as { ok: boolean; pid: number };
    });

    ws.send(JSON.stringify({ type: "sysmon:kill", pid: child.pid }));
    await waitFor(() => killResult !== undefined);
    expect(killResult?.ok).toBe(true);
    expect(killResult?.pid).toBe(child.pid);

    const exit = await exitPromise;
    expect(exit.signal).toBe("SIGTERM");
  });

  it("refuses to kill a process it doesn't own over the wire", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    let killResult: { ok: boolean; error?: string } | undefined;
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; ok?: boolean; error?: string };
      if (msg.type === "sysmon:killResult") killResult = msg as { ok: boolean; error?: string };
    });

    ws.send(JSON.stringify({ type: "sysmon:kill", pid: 1 }));
    await waitFor(() => killResult !== undefined);
    expect(killResult?.ok).toBe(false);
  });

  it("streams a real file's content live over logtail:start, jail-path-resolved", async () => {
    const { app, fsRoot } = await buildTestApp();
    openApp = app;
    mkdirSync(path.join(fsRoot, "logs"));
    const logPath = path.join(fsRoot, "logs", "app.log");
    writeFileSync(logPath, "first line\n");
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    let data = "";
    let ended: { error?: string } | undefined;
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; data?: string; error?: string };
      if (msg.type === "logtail:data" && msg.data) data += msg.data;
      if (msg.type === "logtail:end") ended = { error: msg.error };
    });

    ws.send(JSON.stringify({ type: "logtail:start", id: "log-1", path: "logs/app.log" }));
    await waitFor(() => data.includes("first line"));

    appendFileSync(logPath, "second line\n");
    await waitFor(() => data.includes("second line"));
    expect(ended).toBeUndefined();

    ws.send(JSON.stringify({ type: "logtail:stop", id: "log-1" }));
  });

  it("sends logtail:end with an error for a path that escapes the FS jail", async () => {
    const { app } = await buildTestApp();
    openApp = app;
    const port = await listen(app);
    const cookie = await loginCookie(app);

    const ws = await connect(port, cookie);
    openSockets.push(ws);

    let ended: { error?: string } | undefined;
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; error?: string };
      if (msg.type === "logtail:end") ended = { error: msg.error };
    });

    ws.send(JSON.stringify({ type: "logtail:start", id: "log-2", path: "../../etc/passwd" }));
    await waitFor(() => ended !== undefined);
    expect(ended?.error).toBeTruthy();
  });
});
