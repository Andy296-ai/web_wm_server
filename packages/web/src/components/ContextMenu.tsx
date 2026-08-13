import { useLayoutEffect, useRef } from "react";

export interface ContextMenuItem {
  label: string;
  kbd?: string;
  run: () => void;
}

export type ContextMenuEntry = ContextMenuItem | "sep";

export interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuEntry[];
}

export function ContextMenu({ state, onClose }: { state: ContextMenuState; onClose: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.left = `${Math.min(state.x, window.innerWidth - el.offsetWidth - 10)}px`;
    el.style.top = `${Math.min(state.y, window.innerHeight - el.offsetHeight - 10)}px`;
  }, [state.x, state.y]);

  return (
    <div ref={ref} id="ctx" style={{ left: state.x, top: state.y }}>
      {state.items.map((it, i) =>
        it === "sep" ? (
          <div key={i} className="c-sep" />
        ) : (
          <button
            key={i}
            className="c-i"
            onClick={() => {
              onClose();
              it.run();
            }}
          >
            {it.label}
            {it.kbd && <kbd>{it.kbd}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}
