import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebglAddon } from "@xterm/addon-webgl";
import { Terminal as XTerm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef } from "react";
import { getWindowParams } from "../apps/windowParams";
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
      dataDisposable.dispose();
      unsubscribeData();
      unsubscribeStatus();
      wsClient.send({ type: "pty:kill", id });
      term.dispose();
    };
  }, [windowId]);

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
}
