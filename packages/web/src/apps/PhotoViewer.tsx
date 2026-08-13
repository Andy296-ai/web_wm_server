import { useEffect, useRef, useState, type PointerEvent } from "react";
import { listDir, mediaUrl } from "../lib/fsApi";
import { getWindowParams } from "./windowParams";

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"]);

interface DragState {
  startX: number;
  startY: number;
  origX: number;
  origY: number;
}

export function PhotoViewer({ windowId }: { windowId: string }) {
  const initial = getWindowParams(windowId)?.filePath ?? null;
  const [current, setCurrent] = useState<string | null>(initial);
  const [siblings, setSiblings] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<DragState | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!current) return;
    const dir = current.includes("/") ? current.slice(0, current.lastIndexOf("/")) : "";
    void listDir(dir)
      .then((res) => {
        const images = res.entries
          .filter((e) => !e.isDir && IMAGE_EXT.has(e.name.split(".").pop()?.toLowerCase() ?? ""))
          .map((e) => e.path);
        setSiblings(images);
      })
      .catch(() => setSiblings([]));
  }, [current]);

  // React attaches onWheel as a passive listener, so preventDefault() there is a silent no-op
  // and the desktop scrolls behind the image while zooming — a native listener is required.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    function handleWheel(e: WheelEvent): void {
      e.preventDefault();
      setZoom((z) => Math.max(0.2, Math.min(6, z - e.deltaY * 0.001 * z)));
    }
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  function go(delta: number): void {
    if (!current || siblings.length === 0) return;
    const idx = siblings.indexOf(current);
    if (idx === -1) return;
    setCurrent(siblings[(idx + delta + siblings.length) % siblings.length] as string);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>): void {
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag) return;
    setPan({
      x: drag.origX + (e.clientX - drag.startX),
      y: drag.origY + (e.clientY - drag.startY),
    });
  }
  function onPointerUp(): void {
    dragRef.current = null;
  }

  if (!current) return <div className="photov-error">файл не указан</div>;

  return (
    <div className="photov">
      <div
        ref={canvasRef}
        className="photov-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <img
          src={mediaUrl(current)}
          alt={current}
          draggable={false}
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        />
      </div>
      <div className="photov-bar">
        <button className="btn" disabled={siblings.length < 2} onClick={() => go(-1)}>
          ‹
        </button>
        <span>{current.split("/").pop()}</span>
        <button className="btn" disabled={siblings.length < 2} onClick={() => go(1)}>
          ›
        </button>
      </div>
    </div>
  );
}
