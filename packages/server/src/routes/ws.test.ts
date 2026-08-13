import { mkdirSync, realpathSync } from "node:fs";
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
});
