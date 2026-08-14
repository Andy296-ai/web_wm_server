import { useEffect, useState } from "react";
import { configStore } from "../../config/configStore";
import { useConfig } from "../../config/useConfig";
import { notify } from "../../components/notifications";

function useViewportSize(): { w: number; h: number } {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const onResize = (): void => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

function useFullscreen(): boolean {
  const [fullscreen, setFullscreen] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const onChange = (): void => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  return fullscreen;
}

const MOD_KEY_LABELS: Record<string, string> = {
  super: "Только Super",
  "ctrl+alt": "Ctrl+Alt (по умолчанию)",
  leader: "Leader (Ctrl+Space)",
};

/**
 * Repurposed from the spec's "Мониторы" — a single browser tab has no real multi-monitor concept
 * to manage, so this tab covers the two things that actually ARE "screen/input environment" here:
 * the SUPER-key capture mode (previously only editable by hand in webos.conf, see ModKey in
 * shared/config/types.ts) and live viewport/DPI info. See docs/decisions.md.
 */
export function ScreenTab() {
  const config = useConfig();
  const { w, h } = useViewportSize();
  const fullscreen = useFullscreen();

  return (
    <div className="s-tab">
      <div className="s-sec">Клавиша SUPER</div>
      <p className="s-hint">
        Физический Super обычно перехватывается ОС вне полноэкранного режима — Ctrl+Alt дублирует
        SUPER, пока не выдан navigator.keyboard.lock() (SUPER+M на окне).
      </p>
      <div className="q-pills">
        {(["ctrl+alt", "super", "leader"] as const).map((v) => (
          <button
            key={v}
            className={"q-p" + (config.general.modKey === v ? " act" : "")}
            onClick={() => {
              void configStore.patchValue("general:mod_key", v);
              notify("Клавиша SUPER", MOD_KEY_LABELS[v] ?? v);
            }}
          >
            {v}
          </button>
        ))}
      </div>

      <div className="s-sec">Экран</div>
      <div className="s-info-grid">
        <span>Область просмотра</span>
        <b>
          {w} × {h}
        </b>
        <span>Плотность пикселей</span>
        <b>{window.devicePixelRatio}×</b>
        <span>Полноэкранный режим</span>
        <b>{fullscreen ? "да" : "нет"}</b>
      </div>
      <p className="s-hint">
        Полноэкранный захват — на уровне окна (SUPER+M), а не всего рабочего стола: у каждого окна
        свой полный экран + блокировка клавиатуры.
      </p>
    </div>
  );
}
