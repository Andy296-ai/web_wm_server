import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import type { FsEntry } from "@webos-tide/shared";
import { notify } from "../components/notifications";
import { configStore } from "../config/configStore";
import {
  FsApiError,
  deletePath,
  downloadUrl,
  listDir,
  makeDir,
  renamePath,
  uploadFile,
} from "../lib/fsApi";
import { wmStore } from "../wm/store";
import type { AppId } from "../wm/types";
import { editorStore } from "./editorStore";
import { ConfIcon, FilesIcon, MediaIcon, PdfIcon, PhotoIcon } from "../components/icons";
import { setWindowParams } from "./windowParams";

const PDF_EXT = new Set(["pdf"]);
const AUDIO_EXT = new Set(["mp3", "flac", "wav", "ogg", "oga", "m4a", "aac", "opus"]);
const VIDEO_EXT = new Set(["mp4", "webm", "mkv", "mov", "avi"]);
const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"]);

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i + 1).toLowerCase();
}

function appForFile(name: string): AppId {
  const ext = extOf(name);
  if (PDF_EXT.has(ext)) return "pdf";
  if (AUDIO_EXT.has(ext) || VIDEO_EXT.has(ext)) return "media";
  if (IMAGE_EXT.has(ext)) return "photo";
  return "editor"; // best-effort: server rejects binary content with a clear per-tab error
}

function rowIcon(entry: FsEntry) {
  if (entry.isDir) return <FilesIcon />;
  const ext = extOf(entry.name);
  if (PDF_EXT.has(ext)) return <PdfIcon />;
  if (AUDIO_EXT.has(ext) || VIDEO_EXT.has(ext)) return <MediaIcon />;
  if (IMAGE_EXT.has(ext)) return <PhotoIcon />;
  return <ConfIcon />;
}

function formatSize(bytes: number, isDir: boolean): string {
  if (isDir) return "—";
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}

export function Files() {
  const [currentPath, setCurrentPath] = useState("");
  const [entries, setEntries] = useState<FsEntry[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ path: string; value: string } | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async (targetPath: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await listDir(targetPath);
      setEntries(res.entries);
      setSelected(null);
    } catch (err) {
      setError(err instanceof FsApiError ? err.message : String(err));
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => refresh(currentPath));
  }, [currentPath, refresh]);

  function navigate(path: string): void {
    setCurrentPath(path);
  }

  function openEntry(entry: FsEntry): void {
    if (entry.isDir) {
      navigate(entry.path);
      return;
    }
    const appId = appForFile(entry.name);
    if (appId === "editor") {
      void editorStore.openFile(entry.path);
      wmStore.openApp("editor");
    } else {
      const win = wmStore.spawn(appId);
      setWindowParams(win.id, { filePath: entry.path });
    }
  }

  function openTerminalHere(): void {
    const win = wmStore.spawn("terminal");
    setWindowParams(win.id, { cwd: currentPath });
  }

  async function handleCreateFolder(): Promise<void> {
    if (creating === null) {
      setCreating("");
      return;
    }
    const name = creating.trim();
    setCreating(null);
    if (!name) return;
    try {
      await makeDir(joinPath(currentPath, name));
      await refresh(currentPath);
    } catch (err) {
      notify(
        "Файлы",
        `Не удалось создать папку: ${err instanceof FsApiError ? err.message : err}`,
        "err",
      );
    }
  }

  async function handleRenameSubmit(): Promise<void> {
    if (!renaming) return;
    const { path: fromPath, value } = renaming;
    setRenaming(null);
    const name = value.trim();
    if (!name) return;
    const dir = fromPath.includes("/") ? fromPath.slice(0, fromPath.lastIndexOf("/")) : "";
    const toPath = joinPath(dir, name);
    if (toPath === fromPath) return;
    try {
      await renamePath(fromPath, toPath);
      await refresh(currentPath);
    } catch (err) {
      notify(
        "Файлы",
        `Не удалось переименовать: ${err instanceof FsApiError ? err.message : err}`,
        "err",
      );
    }
  }

  async function handleDelete(): Promise<void> {
    if (!selected) return;
    const name = selected.split("/").pop() ?? selected;
    if (!confirm(`Удалить «${name}»? Это необратимо.`)) return;
    try {
      await deletePath(selected);
      await refresh(currentPath);
    } catch (err) {
      notify(
        "Файлы",
        `Не удалось удалить: ${err instanceof FsApiError ? err.message : err}`,
        "err",
      );
    }
  }

  async function handleSetWallpaper(): Promise<void> {
    if (!selected) return;
    const res = await configStore.patchValue("misc:wallpaper_image", selected);
    if (res.ok) notify("Обои", `«${selected.split("/").pop()}» установлен как обои`);
    else notify("Обои", "Не удалось сохранить — проверьте webos.conf", "err");
  }

  async function handleSlideshowHere(): Promise<void> {
    await configStore.patchValue("misc:slideshow_dir", currentPath);
    const res = await configStore.patchValue("misc:slideshow_enabled", "true");
    if (res.ok) notify("Обои", `Слайд-шоу из «${currentPath || "~"}»`);
    else notify("Обои", "Не удалось сохранить — проверьте webos.conf", "err");
  }

  function handleDownload(): void {
    if (!selected) return;
    const a = document.createElement("a");
    a.href = downloadUrl(selected);
    a.download = selected.split("/").pop() ?? "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      await uploadFile(joinPath(currentPath, file.name), file);
      notify("Файлы", `«${file.name}» загружен`);
      await refresh(currentPath);
    } catch (err) {
      notify(
        "Файлы",
        `Не удалось загрузить: ${err instanceof FsApiError ? err.message : err}`,
        "err",
      );
    }
  }

  const visibleEntries = entries.filter((e) => showHidden || !e.hidden);
  const crumbs = currentPath.split("/").filter(Boolean);

  return (
    <div className="files">
      <div className="f-toolbar">
        <button className="btn" onClick={() => (creating === null ? handleCreateFolder() : void 0)}>
          Новая папка
        </button>
        <button className="btn" onClick={() => fileInputRef.current?.click()}>
          Загрузить
        </button>
        <button className="btn" disabled={!selected} onClick={handleDownload}>
          Скачать
        </button>
        <button
          className="btn"
          disabled={!selected || !IMAGE_EXT.has(extOf(selected))}
          onClick={() => void handleSetWallpaper()}
        >
          Обои
        </button>
        <button className="btn" onClick={() => void handleSlideshowHere()}>
          Слайд-шоу отсюда
        </button>
        <button
          className="btn"
          disabled={!selected}
          onClick={() =>
            selected && setRenaming({ path: selected, value: selected.split("/").pop() ?? "" })
          }
        >
          Переименовать
        </button>
        <button className="btn" disabled={!selected} onClick={() => void handleDelete()}>
          Удалить
        </button>
        <button className="btn" onClick={openTerminalHere}>
          Терминал здесь
        </button>
        <label className="f-hidden-toggle">
          <input
            type="checkbox"
            checked={showHidden}
            onChange={(e) => setShowHidden(e.target.checked)}
          />
          скрытые
        </label>
        <input ref={fileInputRef} type="file" hidden onChange={(e) => void handleFileSelected(e)} />
      </div>

      <div className="f-crumb">
        <button onClick={() => navigate("")}>~</button>
        {crumbs.map((part, i) => (
          <span key={i}>
            {" / "}
            <button onClick={() => navigate(crumbs.slice(0, i + 1).join("/"))}>{part}</button>
          </span>
        ))}
      </div>

      <div className="f-list">
        <div className="f-row hd">
          <span />
          <span>Имя</span>
          <span className="sz">Размер</span>
          <span className="kd">Изменён</span>
        </div>
        {creating !== null && (
          <div className="f-row">
            <span>
              <FilesIcon />
            </span>
            <input
              autoFocus
              className="f-inline-input"
              value={creating}
              onChange={(e) => setCreating(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") void handleCreateFolder();
                else if (e.key === "Escape") setCreating(null);
              }}
              onBlur={() => void handleCreateFolder()}
            />
          </div>
        )}
        {loading && <div className="f-row dim">загрузка…</div>}
        {error && <div className="f-row dim">ошибка: {error}</div>}
        {!loading &&
          !error &&
          visibleEntries.map((entry) =>
            renaming?.path === entry.path ? (
              <div key={entry.path} className="f-row">
                <span>{rowIcon(entry)}</span>
                <input
                  autoFocus
                  className="f-inline-input"
                  value={renaming.value}
                  onChange={(e) => setRenaming({ path: entry.path, value: e.target.value })}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") void handleRenameSubmit();
                    else if (e.key === "Escape") setRenaming(null);
                  }}
                  onBlur={() => void handleRenameSubmit()}
                />
              </div>
            ) : (
              <div
                key={entry.path}
                className={"f-row" + (selected === entry.path ? " sel" : "")}
                onClick={() => setSelected(entry.path)}
                onDoubleClick={() => openEntry(entry)}
              >
                <span>{rowIcon(entry)}</span>
                <span>{entry.name}</span>
                <span className="sz">{formatSize(entry.size, entry.isDir)}</span>
                <span className="kd">{new Date(entry.mtimeMs).toLocaleDateString("ru-RU")}</span>
              </div>
            ),
          )}
        {!loading && !error && visibleEntries.length === 0 && creating === null && (
          <div className="f-row dim">пусто</div>
        )}
      </div>
    </div>
  );
}
