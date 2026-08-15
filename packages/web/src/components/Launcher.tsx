import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FsEntry } from "@webos-tide/shared";
import { buildExtSets, iconForFile, openFsFile } from "../apps/fileAppResolver";
import { APPS } from "../apps/registry";
import { configStore } from "../config/configStore";
import { useConfig } from "../config/useConfig";
import { searchFiles } from "../lib/fsApi";
import { nextWallpaper } from "../lib/wallpaperActions";
import { pinToDock, unpinFromDock } from "../wm/dockActions";
import { wmStore } from "../wm/store";
import type { AppId } from "../wm/types";
import { AppIcon, ConfIcon } from "./icons";
import { notify } from "./notifications";

interface LauncherItem {
  key: string;
  title: string;
  desc: string;
  icon: ReactNode;
  run: () => void;
  /** Only app items are pinnable — action items (wallpaper next, reload config) and file results
   * have no dock icon to represent them. */
  appId?: AppId;
  /** Groups the flat, keyboard-navigable list into labeled sections without breaking ↑/↓. */
  section: "app" | "file";
}

const FILE_SEARCH_MIN_CHARS = 2;
const FILE_SEARCH_DEBOUNCE_MS = 200;

export interface LauncherProps {
  onClose: () => void;
}

export function Launcher({ onClose }: LauncherProps) {
  const config = useConfig();
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items = useMemo<LauncherItem[]>(() => {
    const appItems: LauncherItem[] = (Object.keys(APPS) as AppId[]).map((id) => {
      const def = APPS[id];
      return {
        key: `app:${id}`,
        title: def.title,
        desc: def.keywords.split(" ").slice(0, 2).join(" · "),
        icon: <AppIcon appId={id} />,
        run: () => wmStore.openApp(id),
        appId: id,
        section: "app",
      };
    });
    const actionItems: LauncherItem[] = [
      {
        key: "act:wallpaper",
        title: "Обои: следующие",
        desc: "wallpaper next",
        icon: <ConfIcon />,
        run: nextWallpaper,
        section: "app",
      },
      {
        key: "act:reload",
        title: "Перезагрузить конфиг",
        desc: "reload webos.conf",
        icon: <ConfIcon />,
        run: () => {
          void configStore
            .fetchConfig()
            .then(() => notify("Конфигурация", "webos.conf перезагружен"));
        },
        section: "app",
      },
    ];
    return [...appItems, ...actionItems];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => (it.title + " " + it.desc).toLowerCase().includes(q));
  }, [items, query]);

  const extSets = useMemo(() => buildExtSets(config.apps), [config.apps]);
  const [fileResults, setFileResults] = useState<FsEntry[]>([]);
  const [filesSearching, setFilesSearching] = useState(false);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < FILE_SEARCH_MIN_CHARS) {
      searchSeqRef.current++;
      void Promise.resolve().then(() => {
        setFileResults([]);
        setFilesSearching(false);
      });
      return;
    }
    const seq = ++searchSeqRef.current;
    const t = setTimeout(() => {
      setFilesSearching(true);
      void searchFiles(q)
        .then((res) => {
          if (searchSeqRef.current !== seq) return;
          setFileResults(res.entries);
          setFilesSearching(false);
        })
        .catch(() => {
          if (searchSeqRef.current !== seq) return;
          setFileResults([]);
          setFilesSearching(false);
        });
    }, FILE_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const fileItems = useMemo<LauncherItem[]>(
    () =>
      fileResults.map((entry) => ({
        key: `file:${entry.path}`,
        title: entry.name,
        desc: entry.path,
        icon: iconForFile(entry.name, extSets),
        run: () => openFsFile(entry, extSets),
        section: "file" as const,
      })),
    [fileResults, extSets],
  );

  const combined = useMemo(() => [...filtered, ...fileItems], [filtered, fileItems]);
  const clampedSel = Math.max(0, Math.min(sel, combined.length - 1));

  function runSelected(index: number): void {
    const item = combined[index];
    if (!item) return;
    onClose();
    item.run();
  }

  return (
    <div
      className="ovl"
      id="launcher"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="l-card">
        <div className="l-head">
          <ConfIcon />
          <span>webos.launcher</span>
          <kbd>ESC</kbd>
        </div>
        <input
          id="lQ"
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSel(0);
          }}
          placeholder="приложение, файл или команда…"
          autoComplete="off"
          spellCheck={false}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, combined.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === "Enter") {
              runSelected(clampedSel);
            } else if (e.key === "Escape") {
              onClose();
            }
          }}
        />
        <div id="lList">
          {combined.length === 0 && !filesSearching && (
            <div className="l-it">
              <span className="tx">
                <b style={{ color: "var(--dim)" }}>ничего не найдено</b>
              </span>
            </div>
          )}
          {combined.map((it, i) => {
            const pinned = it.appId ? config.dock.apps.includes(it.appId) : false;
            const isFirstFile = it.section === "file" && combined[i - 1]?.section !== "file";
            return (
              <div key={it.key}>
                {isFirstFile && <div className="l-section">Файлы</div>}
                <div
                  className={"l-it" + (i === clampedSel ? " sel" : "")}
                  onClick={() => runSelected(i)}
                >
                  <span className="ic">{it.icon}</span>
                  <span className="tx">
                    <b>{it.title}</b>
                    <span>{it.desc}</span>
                  </span>
                  {it.appId && (
                    <button
                      className={"l-pin" + (pinned ? " act" : "")}
                      title={pinned ? "Открепить от дока" : "Закрепить в доке"}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (pinned) unpinFromDock(it.appId as AppId);
                        else pinToDock(it.appId as AppId);
                      }}
                    >
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
                        <path d="M8 1.5v6M5 5.5h6l-1 3.5H6l-1-3.5Z" />
                        <path d="M8 9v5.5" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {filesSearching && <div className="l-section">поиск файлов…</div>}
        </div>
        <div className="l-foot">
          <span>{combined.length} пунктов</span>
          <span>↑↓ навигация · Enter запуск</span>
        </div>
      </div>
    </div>
  );
}
