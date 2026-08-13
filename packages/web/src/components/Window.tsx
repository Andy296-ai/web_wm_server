import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { APPS } from "../apps/registry";
import { startFloatDrag } from "../wm/dragController";
import { wmStore } from "../wm/store";
import { useWindow } from "../wm/useWm";
import { AppIcon } from "./icons";

export interface WindowProps {
  id: string;
  focused: boolean;
  children: ReactNode;
}

export function Window({ id, focused, children }: WindowProps) {
  const win = useWindow(id);
  const elRef = useRef<HTMLDivElement | null>(null);
  const [spawning, setSpawning] = useState(true);

  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setSpawning(false));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, []);

  if (!win) return null;
  const rect = win.rect ?? win.frect;
  const app = APPS[win.appId];

  function onHeaderPointerDown(e: ReactPointerEvent<HTMLDivElement>): void {
    if (!win?.floating) return;
    if ((e.target as HTMLElement).closest("button")) return;
    const el = elRef.current;
    if (!el) return;
    startFloatDrag(win.id, win.frect, el, e, "move");
  }

  function onResizePointerDown(e: ReactPointerEvent<HTMLDivElement>): void {
    const el = elRef.current;
    if (!win || !el) return;
    startFloatDrag(win.id, win.frect, el, e, "resize");
  }

  const className = [
    "win",
    focused && "focused",
    win.floating && "float",
    win.dying && "dying",
    spawning && "spawn",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={elRef}
      className={className}
      data-win-id={id}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: win.z }}
      onPointerDown={() => wmStore.focus(id)}
    >
      <div className="wbody">
        <div className="whead" onPointerDown={onHeaderPointerDown}>
          <span className="dots">
            <i />
            <i />
            <i />
          </span>
          <span className="wtitle">
            <AppIcon appId={win.appId} />
            <span>
              {app.title}
              {win.docTitle ? ` — ${win.docTitle}` : ""}
            </span>
          </span>
          <button className="wclose" title="Закрыть (SUPER+C)" onClick={() => wmStore.kill(id)}>
            ×
          </button>
        </div>
        <div className="wcont">{children}</div>
        {win.floating && (
          <div className="rz" title="Потянуть" onPointerDown={onResizePointerDown} />
        )}
      </div>
    </div>
  );
}
