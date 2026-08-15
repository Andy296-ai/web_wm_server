import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebglAddon } from "@xterm/addon-webgl";
import { Terminal as XTerm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef } from "react";
import { getWindowParams } from "../apps/windowParams";
import { recordOsc52Copy } from "../lib/clipboardStore";
import { decodeOsc52Payload } from "../lib/osc52";
import { getWsClient } from "../ws/client";

/** Renders one PTY session over the shared WS connection, inside a WM window. */
export function TerminalWindow({ windowId }: { windowId: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const id = crypto.randomUUID();
    const cwd = getWindowParams(windowId)?.cwd;
    const wsClient = getWsClient();

    const term = new XTerm({
      cursorBlink: true,
      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
      fontSize: 13,
      theme: { background: "#0f171d", foreground: "#dce8e6" },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(new SearchAddon());
    try {
      term.loadAddon(new WebglAddon());
    } catch {
      // WebGL unavailable — xterm falls back to its default renderer.
    }

    term.open(container);
    fitAddon.fit();

    // OSC 52 — a program running in the shell (tmux, vim, a CLI tool) asking to set the *system*
    // clipboard directly, independent of any browser text selection. Only the "set" direction is
    // handled — a `?` query asking to read the clipboard back is deliberately ignored, see
    // lib/osc52.ts and docs/decisions.md.
    const oscDisposable = term.parser.registerOscHandler(52, (data) => {
      const text = decodeOsc52Payload(data);
      if (text === null) return false;
      void navigator.clipboard.writeText(text).then(() => recordOsc52Copy(text));
      return true;
    });

    let hasSpawned = false;
    function spawnOrAttach(): void {
      const size = { cols: term.cols, rows: term.rows };
      if (!hasSpawned) {
        hasSpawned = true;
        wsClient.send({ type: "pty:spawn", id, cwd, ...size });
      } else {
        wsClient.send({ type: "pty:attach", id, ...size });
      }
    }

    const unsubscribeStatus = wsClient.onStatusChange((status) => {
      if (status === "open") spawnOrAttach();
    });
    if (wsClient.getStatus() === "open") spawnOrAttach();

    const unsubscribeData = wsClient.subscribe(id, (msg) => {
      if (msg.type === "pty:data") term.write(msg.data);
      else if (msg.type === "pty:exit") term.write("\r\n\x1b[2m[процесс завершён]\x1b[0m\r\n");
    });

    const dataDisposable = term.onData((data) => {
      wsClient.send({ type: "pty:data", id, data });
    });

    const resizeObserver = new ResizeObserver(() => {
      fitAddon.fit();
      wsClient.send({ type: "pty:resize", id, cols: term.cols, rows: term.rows });
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      oscDisposable.dispose();
      dataDisposable.dispose();
      unsubscribeData();
      unsubscribeStatus();
      wsClient.send({ type: "pty:kill", id });
      term.dispose();
    };
  }, [windowId]);

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
}
