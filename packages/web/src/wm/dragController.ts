import { wmStore } from "./store";
import type { Rect } from "./types";

const MIN_FLOAT_W = 240;
const MIN_FLOAT_H = 160;

/**
 * Imperative pointer-drag for floating windows: move or resize. Writes directly to the DOM
 * element's style during the drag (no React re-render per pointermove — that's the whole point
 * at 60fps) and only commits the final rect to the store once, on pointerup.
 */
export function startFloatDrag(
  windowId: string,
  startRect: Rect,
  el: HTMLElement,
  startEvent: React.PointerEvent,
  mode: "move" | "resize",
): void {
  startEvent.preventDefault();
  const startX = startEvent.clientX;
  const startY = startEvent.clientY;
  document.body.classList.add("dragging");
  el.classList.add(mode === "move" ? "drag" : "resizing");

  function computeRect(clientX: number, clientY: number): Rect {
    const dx = clientX - startX;
    const dy = clientY - startY;
    if (mode === "move") {
      return { ...startRect, x: startRect.x + dx, y: startRect.y + dy };
    }
    return {
      ...startRect,
      w: Math.max(MIN_FLOAT_W, startRect.w + dx),
      h: Math.max(MIN_FLOAT_H, startRect.h + dy),
    };
  }

  function applyToDom(rect: Rect): void {
    el.style.left = `${rect.x}px`;
    el.style.top = `${rect.y}px`;
    el.style.width = `${rect.w}px`;
    el.style.height = `${rect.h}px`;
  }

  function onMove(ev: PointerEvent): void {
    applyToDom(computeRect(ev.clientX, ev.clientY));
  }

  function onUp(ev: PointerEvent): void {
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    document.body.classList.remove("dragging");
    el.classList.remove(mode === "move" ? "drag" : "resizing");
    wmStore.setFloatRect(windowId, computeRect(ev.clientX, ev.clientY));
  }

  document.addEventListener("pointermove", onMove);
  document.addEventListener("pointerup", onUp);
}
