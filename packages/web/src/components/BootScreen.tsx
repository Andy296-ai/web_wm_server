import type { WebosConfig } from "@webos-tide/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { BrandIcon } from "./icons";

export interface BootScreenProps {
  config: WebosConfig;
  onDone: () => void;
}

const LINE_INTERVAL_MS = 170;
const FIRST_LINE_DELAY_MS = 180;
const TAIL_DELAY_MS = 420;
const SKIP_FADE_MS = 350;
const FADE_MS = 600;

export function BootScreen({ config, onDone }: BootScreenProps) {
  const allLines = useMemo(
    () => [
      `webOS kernel 1.0.4-tide · ${new Date().toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" })}`,
      "чтение /etc/webos/webos.conf … ok",
      `компонитор: webwm · тайлинг ${config.general.layout}`,
      `декорации: blur ${config.decoration.blurSize}px · rounding ${config.general.rounding} · gaps ${config.general.gapsIn}/${config.general.gapsOut}`,
      `биндов загружено: ${config.binds.length}`,
      "панель waybar-web … ok",
      `exec-once: ${config.execs.join(", ") || "—"}`,
      "готово. добро пожаловать ▸",
    ],
    [config],
  );

  const [lines, setLines] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);
  const [barFilled, setBarFilled] = useState(false);
  const finishedRef = useRef(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setBarFilled(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let acc = FIRST_LINE_DELAY_MS;
    allLines.forEach((line) => {
      timers.push(
        setTimeout(() => {
          setLines((prev) => [...prev, line]);
        }, acc),
      );
      acc += LINE_INTERVAL_MS;
    });
    timers.push(setTimeout(finish, acc + TAIL_DELAY_MS));

    function finish(): void {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setLines(allLines);
      setFinished(true);
      setTimeout(onDone, FADE_MS);
    }

    return () => timers.forEach(clearTimeout);
  }, [allLines, onDone]);

  function skip(): void {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setLines(allLines);
    setFinished(true);
    setTimeout(onDone, SKIP_FADE_MS);
  }

  return (
    <div id="boot" className={finished ? "done" : ""} onClick={skip}>
      <div className="b-logo">
        <BrandIcon />
        <div className="b-name">
          web<i>OS</i>
        </div>
      </div>
      <div id="bootLog">
        {lines.map((l, i) => (
          <div key={i}>
            <span className="ok">[ OK ]</span> {l}
          </div>
        ))}
      </div>
      <div className="b-bar">
        <i style={{ width: barFilled ? "100%" : "0%" }} />
      </div>
      <div className="b-tip">конфигурируется через webos.conf · вдохновлено Hyprland</div>
    </div>
  );
}
