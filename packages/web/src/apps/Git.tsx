import type { GitFileChange, GitLogEntry } from "@webos-tide/shared";
import { useEffect, useState } from "react";
import { notify } from "../components/notifications";
import {
  GitApiError,
  gitCommit,
  gitDiff,
  gitLog,
  gitPush,
  gitStage,
  gitStatus,
  gitUnstage,
} from "../lib/gitApi";
import { getWindowParams } from "./windowParams";

interface StatusState {
  isRepo: boolean;
  branch: string;
  staged: GitFileChange[];
  unstaged: GitFileChange[];
  untracked: string[];
}

function errorMessage(err: unknown): string {
  return err instanceof GitApiError ? err.message : String(err);
}

function DiffPanel({ text, title, onClose }: { text: string; title: string; onClose: () => void }) {
  return (
    <div className="dk-logs">
      <div className="dk-logs-head">
        <b>{title}</b>
        <div>
          <button className="btn" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
      <pre className="dk-logs-body">{text || "(нет изменений)"}</pre>
    </div>
  );
}

/** `windowId` reads the repo path Files.tsx's "Git" toolbar button set via `setWindowParams`
 * (the same `cwd` field "open terminal here" uses) — falls back to an empty path input the user
 * can type into directly, so this app doesn't strictly require being opened from Files. */
export function Git({ windowId }: { windowId: string }) {
  const [path, setPath] = useState(() => getWindowParams(windowId)?.cwd ?? "");
  const [status, setStatus] = useState<StatusState | null>(null);
  const [log, setLog] = useState<GitLogEntry[]>([]);
  const [message, setMessage] = useState("");
  const [diff, setDiff] = useState<{ title: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh(): Promise<void> {
    setBusy(true);
    try {
      const [s, l] = await Promise.all([gitStatus(path), gitLog(path)]);
      setStatus(s);
      setLog(l.entries);
    } catch (err) {
      notify("Git", errorMessage(err), "err");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    // deferred to a microtask — refresh()'s first line is a synchronous setState, which React's
    // lint rule flags when called directly from an effect body (same pattern used elsewhere).
    void Promise.resolve().then(() => refresh());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  async function viewDiff(file: string, staged: boolean): Promise<void> {
    try {
      const res = await gitDiff(path, file, staged);
      setDiff({ title: `${staged ? "В индексе" : "Изменения"} — ${file}`, text: res.diff });
    } catch (err) {
      notify("Git", errorMessage(err), "err");
    }
  }

  async function stage(file: string): Promise<void> {
    try {
      await gitStage(path, file);
      await refresh();
    } catch (err) {
      notify("Git", errorMessage(err), "err");
    }
  }

  async function unstage(file: string): Promise<void> {
    try {
      await gitUnstage(path, file);
      await refresh();
    } catch (err) {
      notify("Git", errorMessage(err), "err");
    }
  }

  async function commit(): Promise<void> {
    try {
      await gitCommit(path, message);
      setMessage("");
      notify("Git", "Коммит создан");
      await refresh();
    } catch (err) {
      notify("Git", errorMessage(err), "err");
    }
  }

  async function push(): Promise<void> {
    if (!confirm(`Отправить изменения в удалённый репозиторий (ветка «${status?.branch}»)?`))
      return;
    try {
      const res = await gitPush(path);
      const firstLine = res.output.split("\n")[0];
      notify("Git", firstLine ? `Отправлено: ${firstLine}` : "Отправлено");
    } catch (err) {
      notify("Git", errorMessage(err), "err");
    }
  }

  const unindexedCount = (status?.unstaged.length ?? 0) + (status?.untracked.length ?? 0);

  return (
    <div className="git-app">
      <div className="s-row" style={{ margin: 12 }}>
        <input
          className="s-ext-input"
          value={path}
          spellCheck={false}
          placeholder="путь к репозиторию внутри файлового джейла"
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") void refresh();
          }}
        />
        <button className="btn" disabled={busy} onClick={() => void refresh()}>
          Обновить
        </button>
      </div>

      {status && !status.isRepo && (
        <p className="s-hint" style={{ margin: "0 12px" }}>
          «{path || "/"}» — не git-репозиторий (нет .git).
        </p>
      )}

      {status?.isRepo && (
        <>
          <div className="s-hint" style={{ margin: "0 12px 8px" }}>
            Ветка: <b>{status.branch || "(нет коммитов)"}</b>
          </div>

          <div className="s-sec" style={{ margin: "0 12px" }}>
            В индексе ({status.staged.length})
          </div>
          <div className="git-files">
            {status.staged.map((f) => (
              <div className="git-file-row" key={f.path}>
                <span>{f.path}</span>
                <span className="dim">{f.status}</span>
                <button className="btn" onClick={() => void viewDiff(f.path, true)}>
                  Diff
                </button>
                <button className="btn" onClick={() => void unstage(f.path)}>
                  Убрать
                </button>
              </div>
            ))}
            {status.staged.length === 0 && <div className="git-file-row dim">Пусто</div>}
          </div>

          <div className="s-sec" style={{ margin: "12px 12px 0" }}>
            Не проиндексировано ({unindexedCount})
          </div>
          <div className="git-files">
            {status.unstaged.map((f) => (
              <div className="git-file-row" key={f.path}>
                <span>{f.path}</span>
                <span className="dim">{f.status}</span>
                <button className="btn" onClick={() => void viewDiff(f.path, false)}>
                  Diff
                </button>
                <button className="btn" onClick={() => void stage(f.path)}>
                  Добавить
                </button>
              </div>
            ))}
            {status.untracked.map((f) => (
              <div className="git-file-row" key={f}>
                <span>{f}</span>
                <span className="dim">новый</span>
                <span />
                <button className="btn" onClick={() => void stage(f)}>
                  Добавить
                </button>
              </div>
            ))}
            {unindexedCount === 0 && <div className="git-file-row dim">Пусто</div>}
          </div>

          <div className="s-row" style={{ margin: "12px 12px 0" }}>
            <textarea
              className="git-commit-msg"
              value={message}
              placeholder="сообщение коммита"
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
            />
          </div>
          <div className="s-row" style={{ margin: "8px 12px 12px" }}>
            <button
              className="btn acc"
              disabled={!message.trim() || status.staged.length === 0}
              onClick={() => void commit()}
            >
              Закоммитить
            </button>
            <button className="btn" onClick={() => void push()}>
              Push
            </button>
          </div>

          <div className="s-sec" style={{ margin: "0 12px" }}>
            История
          </div>
          <div className="git-log">
            {log.map((entry) => (
              <div className="git-log-row" key={entry.hash}>
                <kbd>{entry.shortHash}</kbd>
                <span>{entry.subject}</span>
                <span className="dim">{entry.author}</span>
              </div>
            ))}
            {log.length === 0 && <div className="git-log-row dim">Нет коммитов</div>}
          </div>
        </>
      )}

      {diff && <DiffPanel text={diff.text} title={diff.title} onClose={() => setDiff(null)} />}
    </div>
  );
}
