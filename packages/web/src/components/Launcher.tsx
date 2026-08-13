import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { APPS } from "../apps/registry";
import { configStore } from "../config/configStore";
import { nextWallpaper } from "../lib/wallpaperActions";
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
}

export interface LauncherProps {
  onClose: () => void;
}

export function Launcher({ onClose }: LauncherProps) {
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
      };
    });
    const actionItems: LauncherItem[] = [
      {
        key: "act:wallpaper",
        title: "Обои: следующие",
        desc: "wallpaper next",
        icon: <ConfIcon />,
        run: nextWallpaper,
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
      },
    ];
    return [...appItems, ...actionItems];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => (it.title + " " + it.desc).toLowerCase().includes(q));
  }, [items, query]);

  const clampedSel = Math.max(0, Math.min(sel, filtered.length - 1));

  function runSelected(index: number): void {
    const item = filtered[index];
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
          placeholder="приложение или команда…"
          autoComplete="off"
          spellCheck={false}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, filtered.length - 1));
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
          {filtered.length === 0 && (
            <div className="l-it">
              <span className="tx">
                <b style={{ color: "var(--dim)" }}>ничего не найдено</b>
              </span>
            </div>
          )}
          {filtered.map((it, i) => (
            <div
              key={it.key}
              className={"l-it" + (i === clampedSel ? " sel" : "")}
              onClick={() => runSelected(i)}
            >
              <span className="ic">{it.icon}</span>
              <span className="tx">
                <b>{it.title}</b>
                <span>{it.desc}</span>
              </span>
            </div>
          ))}
        </div>
        <div className="l-foot">
          <span>{filtered.length} пунктов</span>
          <span>↑↓ навигация · Enter запуск</span>
        </div>
      </div>
    </div>
  );
}
