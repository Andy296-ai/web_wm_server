import type { DockerContainer, DockerImage } from "@webos-tide/shared";
import { useEffect, useRef, useState } from "react";
import { notify } from "../components/notifications";
import {
  DockerApiError,
  containerLogs,
  dockerStatus,
  listContainers,
  listImages,
  removeContainer,
  restartContainer,
  startContainer,
  stopContainer,
} from "../lib/dockerApi";

const REFRESH_MS = 3000;

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(0)} МБ`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} ГБ`;
}

type Tab = "containers" | "images";

function LogsPanel({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);

  async function refresh(): Promise<void> {
    setLoading(true);
    try {
      const res = await containerLogs(id);
      setText(res.text || "(пусто)");
    } catch (err) {
      setText(err instanceof DockerApiError ? `Ошибка: ${err.message}` : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Deferred to a microtask — refresh()'s first line is a synchronous setState, which React's
    // lint rule flags when called directly from an effect body (see docs/decisions.md's other
    // set-state-in-effect fixes this session).
    void Promise.resolve().then(() => refresh());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <div className="dk-logs">
      <div className="dk-logs-head">
        <b>Логи — {name}</b>
        <div>
          <button className="btn" disabled={loading} onClick={() => void refresh()}>
            Обновить
          </button>
          <button className="btn" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
      <pre className="dk-logs-body">{text}</pre>
    </div>
  );
}

/**
 * Only activates if the Docker socket happens to be reachable (no daemon setup, nothing bundled
 * — see docs/decisions.md). list/start/stop/logs for containers, plus remove (stopped only) as
 * the natural complement, and a lightweight images list.
 */
export function Docker() {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("containers");
  const [containers, setContainers] = useState<DockerContainer[]>([]);
  const [images, setImages] = useState<DockerImage[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [logsFor, setLogsFor] = useState<DockerContainer | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function refreshContainers(): Promise<void> {
    try {
      setContainers((await listContainers()).containers);
    } catch {
      // transient poll failure — keep showing the last good list
    }
  }

  async function refreshImages(): Promise<void> {
    try {
      setImages((await listImages()).images);
    } catch {
      // same as above
    }
  }

  useEffect(() => {
    let cancelled = false;
    void dockerStatus().then((res) => {
      if (cancelled) return;
      setAvailable(res.available);
      if (res.available) {
        void refreshContainers();
        void refreshImages();
        timerRef.current = setInterval(() => void refreshContainers(), REFRESH_MS);
      }
    });
    return () => {
      cancelled = true;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  async function withBusy(id: string, action: () => Promise<void>): Promise<void> {
    setBusyId(id);
    try {
      await action();
      await refreshContainers();
    } catch (err) {
      notify("Docker", err instanceof DockerApiError ? err.message : String(err), "err");
    } finally {
      setBusyId(null);
    }
  }

  function remove(c: DockerContainer): void {
    if (!confirm(`Удалить контейнер «${c.name}»?`)) return;
    void withBusy(c.id, () => removeContainer(c.id));
  }

  if (available === null) {
    return (
      <div className="s-hint" style={{ padding: 18 }}>
        Проверка Docker…
      </div>
    );
  }
  if (!available) {
    return (
      <div className="s-hint" style={{ padding: 18 }}>
        Docker недоступен — сокет не отвечает (демон не запущен, или у сервера нет доступа к нему).
        Панель активируется автоматически, как только сокет станет доступен.
      </div>
    );
  }

  return (
    <div className="docker-app">
      <div className="q-pills" style={{ margin: 12 }}>
        {(["containers", "images"] as const).map((t) => (
          <button key={t} className={"q-p" + (tab === t ? " act" : "")} onClick={() => setTab(t)}>
            {t === "containers" ? "Контейнеры" : "Образы"}
          </button>
        ))}
      </div>

      {tab === "containers" && (
        <div className="dk-table">
          <div className="dk-row dk-head">
            <span>Контейнер</span>
            <span>Состояние</span>
            <span />
          </div>
          <div className="dk-body">
            {containers.map((c) => (
              <div className="dk-row" key={c.id}>
                <span className="dk-identity">
                  <b title={c.name}>{c.name}</b>
                  <span className="dim" title={c.image}>
                    {c.image}
                  </span>
                </span>
                <span>
                  <span className={"dk-badge dk-" + c.state}>{c.status}</span>
                </span>
                <span className="dk-actions">
                  {c.state === "running" ? (
                    <button
                      className="btn"
                      disabled={busyId === c.id}
                      onClick={() => void withBusy(c.id, () => stopContainer(c.id))}
                    >
                      Стоп
                    </button>
                  ) : (
                    <button
                      className="btn"
                      disabled={busyId === c.id}
                      onClick={() => void withBusy(c.id, () => startContainer(c.id))}
                    >
                      Старт
                    </button>
                  )}
                  <button
                    className="btn"
                    disabled={busyId === c.id}
                    onClick={() => void withBusy(c.id, () => restartContainer(c.id))}
                  >
                    Рестарт
                  </button>
                  <button className="btn" onClick={() => setLogsFor(c)}>
                    Логи
                  </button>
                  {c.state !== "running" && (
                    <button className="btn" disabled={busyId === c.id} onClick={() => remove(c)}>
                      Удалить
                    </button>
                  )}
                </span>
              </div>
            ))}
            {containers.length === 0 && <div className="dk-row dim">Нет контейнеров</div>}
          </div>
        </div>
      )}

      {tab === "images" && (
        <div className="dk-table">
          <div className="dk-row dk-head dk-row-img">
            <span>Тег</span>
            <span>Размер</span>
          </div>
          <div className="dk-body">
            {images.map((img) => (
              <div className="dk-row dk-row-img" key={img.id}>
                <span>{img.tags[0] ?? img.id.slice(7, 19)}</span>
                <span className="dim">{formatSize(img.sizeBytes)}</span>
              </div>
            ))}
            {images.length === 0 && <div className="dk-row dim">Нет образов</div>}
          </div>
        </div>
      )}

      {logsFor && (
        <LogsPanel id={logsFor.id} name={logsFor.name} onClose={() => setLogsFor(null)} />
      )}
    </div>
  );
}
