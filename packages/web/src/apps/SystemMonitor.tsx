import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { notify } from "../components/notifications";
import { getWsClient } from "../ws/client";
import { sysmonStore } from "./sysmonStore";

function formatKb(kb: number): string {
  if (kb < 1024) return `${Math.round(kb)} КБ`;
  if (kb < 1024 * 1024) return `${(kb / 1024).toFixed(1)} МБ`;
  return `${(kb / 1024 / 1024).toFixed(2)} ГБ`;
}

function formatBps(bps: number): string {
  if (bps < 1024) return `${Math.round(bps)} Б/с`;
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(1)} КБ/с`;
  return `${(bps / 1024 / 1024).toFixed(1)} МБ/с`;
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const parts: string[] = [];
  if (d) parts.push(`${d}д`);
  if (d || h) parts.push(`${h}ч`);
  parts.push(`${m}м`);
  return parts.join(" ");
}

function Gauge({ label, percent, detail }: { label: string; percent: number; detail: string }) {
  return (
    <div className="sm-gauge">
      <div className="sm-gauge-head">
        <span>{label}</span>
        <b>{percent.toFixed(0)}%</b>
      </div>
      <div className="sm-gauge-bar">
        <div
          className="sm-gauge-fill"
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>
      <div className="sm-gauge-detail">{detail}</div>
    </div>
  );
}

type SortKey = "cpu" | "mem";

/**
 * Live system monitor — CPU/memory/disk/network from real `/proc` snapshots streamed over the
 * existing `/ws` connection (`services/sysmon.ts`/`sysmonHub.ts` server-side), process list with
 * kill restricted to the server's own OS user (re-checked server-side regardless of what this
 * table shows — see docs/decisions.md).
 */
export function SystemMonitor() {
  useEffect(() => sysmonStore.acquire(), []);
  const state = useSyncExternalStore(sysmonStore.subscribe, sysmonStore.getSnapshot);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("cpu");

  useEffect(
    () =>
      getWsClient().onMessage((msg) => {
        if (msg.type !== "sysmon:killResult") return;
        if (msg.ok) notify("Монитор", `Процесс ${msg.pid} завершён`);
        else notify("Монитор", `Не удалось завершить ${msg.pid}: ${msg.error ?? "ошибка"}`, "err");
      }),
    [],
  );

  const processes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? state.processes.filter((p) => p.name.toLowerCase().includes(q) || String(p.pid).includes(q))
      : state.processes;
    return [...filtered].sort((a, b) =>
      sortKey === "cpu" ? b.cpuPercent - a.cpuPercent : b.memKb - a.memKb,
    );
  }, [state.processes, query, sortKey]);

  function kill(pid: number, name: string): void {
    if (!confirm(`Завершить процесс «${name}» (pid ${pid})?`)) return;
    sysmonStore.killProcess(pid);
  }

  const memPercent = state.memTotalKb > 0 ? (state.memUsedKb / state.memTotalKb) * 100 : 0;

  return (
    <div className="sysmon">
      {!state.connected && <div className="s-hint">Подключение…</div>}
      <div className="sm-gauges">
        <Gauge label="CPU" percent={state.cpuPercent} detail={`${state.cpuPercent.toFixed(1)}%`} />
        <Gauge
          label="Память"
          percent={memPercent}
          detail={`${formatKb(state.memUsedKb)} / ${formatKb(state.memTotalKb)}`}
        />
        {state.disks.map((d) => (
          <Gauge
            key={d.mount}
            label={`Диск ${d.mount}`}
            percent={d.totalKb > 0 ? (d.usedKb / d.totalKb) * 100 : 0}
            detail={`${formatKb(d.usedKb)} / ${formatKb(d.totalKb)}`}
          />
        ))}
      </div>

      <div className="sm-chips">
        <div className="chip">⏱ {formatUptime(state.uptimeSec)}</div>
        <div className="chip">↓ {formatBps(state.netRxBps)}</div>
        <div className="chip">↑ {formatBps(state.netTxBps)}</div>
      </div>

      <div className="sm-toolbar">
        <input
          className="s-ext-input"
          placeholder="Поиск процесса или pid…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="q-pills">
          {(["cpu", "mem"] as const).map((k) => (
            <button
              key={k}
              className={"q-p" + (sortKey === k ? " act" : "")}
              onClick={() => setSortKey(k)}
            >
              {k === "cpu" ? "CPU" : "Память"}
            </button>
          ))}
        </div>
      </div>

      <div className="sm-table">
        <div className="sm-row sm-head">
          <span>PID</span>
          <span>Имя</span>
          <span>CPU%</span>
          <span>Память</span>
          <span />
        </div>
        <div className="sm-body">
          {processes.map((p) => (
            <div className="sm-row" key={p.pid}>
              <span className="dim">{p.pid}</span>
              <span>{p.name}</span>
              <span>{p.cpuPercent.toFixed(1)}</span>
              <span>{formatKb(p.memKb)}</span>
              <span>
                {p.ownedByCurrentUser ? (
                  <button className="btn" onClick={() => kill(p.pid, p.name)}>
                    Завершить
                  </button>
                ) : (
                  <span className="dim" title="Не ваш процесс — завершение недоступно">
                    —
                  </span>
                )}
              </span>
            </div>
          ))}
          {processes.length === 0 && <div className="sm-row dim">Ничего не найдено</div>}
        </div>
      </div>
    </div>
  );
}
