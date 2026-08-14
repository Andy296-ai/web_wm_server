import type { SystemdUnit } from "@webos-tide/shared";
import { useEffect, useRef, useState } from "react";
import { notify } from "../components/notifications";
import { SystemdApiError, systemdStatus, systemdUnits } from "../lib/systemdApi";
import { getWsClient } from "../ws/client";
import { getWindowParams } from "./windowParams";

type Tab = "file" | "systemd";

function FileTailTab({ initialPath }: { initialPath: string }) {
  const [path, setPath] = useState(initialPath);
  const [running, setRunning] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const idRef = useRef<string | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const bodyRef = useRef<HTMLPreElement | null>(null);

  function stop(): void {
    if (idRef.current) getWsClient().send({ type: "logtail:stop", id: idRef.current });
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    idRef.current = null;
    setRunning(false);
  }

  function start(): void {
    if (!path.trim()) return;
    stop();
    setText("");
    setError(null);
    const id = crypto.randomUUID();
    idRef.current = id;
    const client = getWsClient();
    unsubscribeRef.current = client.subscribe(id, (msg) => {
      if (msg.type === "logtail:data") {
        setText((t) => t + msg.data);
      } else if (msg.type === "logtail:end") {
        setRunning(false);
        if (msg.error) setError(msg.error);
      }
    });
    client.send({ type: "logtail:start", id, path });
    setRunning(true);
  }

  useEffect(() => {
    // deferred to a microtask — start()'s first line is a synchronous setState, which React's
    // lint rule flags when called directly from an effect body (same pattern used elsewhere).
    if (initialPath) void Promise.resolve().then(() => start());
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [text]);

  return (
    <>
      <div className="s-row" style={{ margin: 12 }}>
        <input
          className="s-ext-input"
          value={path}
          spellCheck={false}
          placeholder="путь к файлу внутри файлового джейла"
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") start();
          }}
        />
        {running ? (
          <button className="btn" onClick={stop}>
            Остановить
          </button>
        ) : (
          <button className="btn acc" onClick={start}>
            Начать
          </button>
        )}
      </div>
      {error && (
        <p className="s-hint" style={{ margin: "0 12px", color: "var(--coral)" }}>
          {error}
        </p>
      )}
      <pre ref={bodyRef} className="dk-logs-body log-tail-body">
        {text || (running ? "ожидание новых строк…" : "")}
      </pre>
    </>
  );
}

function SystemdTab() {
  const [units, setUnits] = useState<SystemdUnit[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [statusText, setStatusText] = useState("");

  useEffect(() => {
    void systemdUnits()
      .then((res) => setUnits(res.units))
      .catch((err: unknown) => {
        notify("Логи", err instanceof SystemdApiError ? err.message : String(err), "err");
      });
  }, []);

  async function viewStatus(unit: string): Promise<void> {
    setSelected(unit);
    setStatusText("");
    try {
      const res = await systemdStatus(unit);
      setStatusText(res.text);
    } catch (err) {
      setStatusText(err instanceof SystemdApiError ? err.message : String(err));
    }
  }

  const q = query.trim().toLowerCase();
  const filtered = q ? units.filter((u) => u.unit.toLowerCase().includes(q)) : units;

  return (
    <>
      <div className="s-row" style={{ margin: 12 }}>
        <input
          className="s-ext-input"
          value={query}
          spellCheck={false}
          placeholder="поиск юнита…"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="dk-table" style={{ margin: "0 12px 12px" }}>
        <div className="dk-row dk-head dk-row-img">
          <span>Юнит</span>
          <span>Статус</span>
        </div>
        <div className="dk-body">
          {filtered.slice(0, 200).map((u) => (
            <div
              className="dk-row dk-row-img"
              key={u.unit}
              onClick={() => void viewStatus(u.unit)}
              style={{ cursor: "pointer" }}
            >
              <span>{u.unit}</span>
              <span>
                <span className={"dk-badge" + (u.active === "active" ? " dk-running" : "")}>
                  {u.active}/{u.sub}
                </span>
              </span>
            </div>
          ))}
          {filtered.length === 0 && <div className="dk-row dim">Ничего не найдено</div>}
        </div>
      </div>
      {selected && (
        <div className="dk-logs">
          <div className="dk-logs-head">
            <b>systemctl status — {selected}</b>
            <div>
              <button className="btn" onClick={() => setSelected(null)}>
                Закрыть
              </button>
            </div>
          </div>
          <pre className="dk-logs-body">{statusText || "загрузка…"}</pre>
        </div>
      )}
    </>
  );
}

/**
 * Read-only systemd tab by design (list/status only, no start/stop/restart/enable) — a
 * conservative default for a feature that reaches arbitrary system services rather than a
 * jailed filesystem or user-owned containers, not something explicitly requested beyond
 * "unit status". See docs/decisions.md.
 */
export function Logs({ windowId }: { windowId: string }) {
  const [tab, setTab] = useState<Tab>("file");
  const initialPath = getWindowParams(windowId)?.filePath ?? "";

  return (
    <div className="git-app">
      <div className="q-pills" style={{ margin: 12 }}>
        {(["file", "systemd"] as const).map((t) => (
          <button key={t} className={"q-p" + (tab === t ? " act" : "")} onClick={() => setTab(t)}>
            {t === "file" ? "Файл" : "systemd"}
          </button>
        ))}
      </div>
      <div style={{ display: tab === "file" ? "block" : "none" }}>
        <FileTailTab initialPath={initialPath} />
      </div>
      {tab === "systemd" && <SystemdTab />}
    </div>
  );
}
