import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import type { FsEntry } from "@webos-tide/shared";
import { notify } from "../components/notifications";
import { configStore } from "../config/configStore";
import { useConfig } from "../config/useConfig";
import { ArchiveApiError, archiveStatus, createArchive, extractArchive } from "../lib/archiveApi";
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

/** `config.apps.*` (see AppsConfig), as Sets — built once per config change, not once per file
 * row, by the `useMemo` in `Files()`. */
interface ExtSets {
  pdf: Set<string>;
  audio: Set<string>;
  video: Set<string>;
  image: Set<string>;
}

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i + 1).toLowerCase();
}

function appForFile(name: string, ext: ExtSets): AppId {
  const e = extOf(name);
  if (ext.pdf.has(e)) return "pdf";
  if (ext.audio.has(e) || ext.video.has(e)) return "media";
  if (ext.image.has(e)) return "photo";
  return "editor"; // best-effort: server rejects binary content with a clear per-tab error
}

function rowIcon(entry: FsEntry, ext: ExtSets) {
  if (entry.isDir) return <FilesIcon />;
  const e = extOf(entry.name);
  if (ext.pdf.has(e)) return <PdfIcon />;
  if (ext.audio.has(e) || ext.video.has(e)) return <MediaIcon />;
  if (ext.image.has(e)) return <PhotoIcon />;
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

function isArchiveName(name: string): boolean {
  return name.endsWith(".zip") || name.endsWith(".tar.gz") || name.endsWith(".tgz");
}

export function Files() {
  const config = useConfig();
  const extSets = useMemo<ExtSets>(
    () => ({
      pdf: new Set(config.apps.pdfExt),
      audio: new Set(config.apps.audioExt),
      video: new Set(config.apps.videoExt),
      image: new Set(config.apps.imageExt),
    }),
    [config.apps],
  );
  const [currentPath, setCurrentPath] = useState("");
  const [entries, setEntries] = useState<FsEntry[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ path: string; value: string } | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [zipEnabled, setZipEnabled] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void archiveStatus().then((s) => setZipEnabled(s.zip && s.unzip));
  }, []);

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
    const appId = appForFile(entry.name, extSets);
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

  function openGitHere(): void {
    const win = wmStore.spawn("git");
    setWindowParams(win.id, { cwd: currentPath });
  }

  function openLogsHere(): void {
    if (!selected) return;
    const win = wmStore.spawn("logs");
    setWindowParams(win.id, { filePath: selected });
  }

  async function handleArchive(format: "zip" | "tar.gz"): Promise<void> {
    if (!selected) return;
    const sourceName = selected.split("/").pop() ?? selected;
    const ext = format === "zip" ? ".zip" : ".tar.gz";
    const destName = sourceName.replace(/\.[^./]+$/, "") + ext;
    try {
      await createArchive(currentPath, sourceName, destName, format);
      notify("Файлы", `«${destName}» создан`);
      await refresh(currentPath);
    } catch (err) {
      notify("Файлы", err instanceof ArchiveApiError ? err.message : String(err), "err");
    }
  }

  async function handleExtract(): Promise<void> {
    if (!selected) return;
    const archiveName = selected.split("/").pop() ?? selected;
    try {
      const res = await extractArchive(currentPath, archiveName);
      notify("Файлы", `Распаковано в «${res.destPath}»`);
      await refresh(currentPath);
    } catch (err) {
      notify("Файлы", err instanceof ArchiveApiError ? err.message : String(err), "err");
    }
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
          disabled={!selected || !extSets.image.has(extOf(selected))}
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
        <button className="btn" onClick={openGitHere}>
          Git
        </button>
        <button
          className="btn"
          disabled={!selected}
          onClick={() => void handleArchive("tar.gz")}
          title="Архивировать в .tar.gz"
        >
          Архив (.tar.gz)
        </button>
        {zipEnabled && (
          <button
            className="btn"
            disabled={!selected}
            onClick={() => void handleArchive("zip")}
            title="Архивировать в .zip"
          >
            Архив (.zip)
          </button>
        )}
        <button
          className="btn"
          disabled={!selected || !isArchiveName(selected)}
          onClick={() => void handleExtract()}
        >
          Извлечь
        </button>
        <button className="btn" disabled={!selected} onClick={openLogsHere}>
          Логи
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
                <span>{rowIcon(entry, extSets)}</span>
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
                <span>{rowIcon(entry, extSets)}</span>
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
