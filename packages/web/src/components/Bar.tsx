import { useEffect, useState } from "react";
import { APPS } from "../apps/registry";
import { useConfig } from "../config/useConfig";
import { WORKSPACE_COUNT, wmStore } from "../wm/store";
import { useWmState } from "../wm/useWm";
import { BrandIcon, ClipboardIcon } from "./icons";

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
}
interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<BatteryManagerLike>;
}

export interface BarProps {
  onToggleQuickSettings: () => void;
  onToggleCalendar: () => void;
  onToggleClipboard: () => void;
}

export function Bar({ onToggleQuickSettings, onToggleCalendar, onToggleClipboard }: BarProps) {
  const wm = useWmState();
  const config = useConfig();
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString("ru-RU"));
  const [online, setOnline] = useState(() => navigator.onLine);
  const [battery, setBattery] = useState<{ level: number; charging: boolean } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date().toLocaleTimeString("ru-RU")), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const update = (): void => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    const nav = navigator as NavigatorWithBattery;
    if (!nav.getBattery) return;
    let battMgr: BatteryManagerLike | null = null;
    const update = (): void => {
      if (battMgr) setBattery({ level: battMgr.level, charging: battMgr.charging });
    };
    nav.getBattery().then((mgr) => {
      battMgr = mgr;
      update();
      mgr.addEventListener("levelchange", update);
      mgr.addEventListener("chargingchange", update);
    });
    return () => {
      battMgr?.removeEventListener("levelchange", update);
      battMgr?.removeEventListener("chargingchange", update);
    };
  }, []);

  const focused = wm.focusedId ? wm.windows[wm.focusedId] : null;

  return (
    <div id="bar">
      <div className="brand" title="webOS Tide">
        <BrandIcon />
        <b>
          web<i>OS</i>
        </b>
      </div>
      <div id="wsPills">
        {Array.from({ length: WORKSPACE_COUNT }, (_, i) => {
          const occupied = Object.values(wm.windows).some((w) => w.ws === i);
          const className = ["pill", i === wm.activeWs && "act", occupied && "occ"]
            .filter(Boolean)
            .join(" ");
          return (
            <button key={i} className={className} onClick={() => wmStore.switchWorkspace(i)}>
              {i === 9 ? "0" : i + 1}
            </button>
          );
        })}
      </div>
      <div id="barTitle">
        {focused && (
          <>
            <b>❯</b> {APPS[focused.appId].title}
            {focused.docTitle ? ` — ${focused.docTitle}` : ""}
          </>
        )}
      </div>
      <div className="chips">
        <div className="chip" title="hostname из webos.conf">
          ⌂ <b>{config.misc.hostname}</b>
        </div>
        <div className="chip">
          <span className={"d" + (online ? "" : " off")} />
          <b>{online ? "online" : "offline"}</b>
        </div>
        <div className="chip" title="Микшер (демо)">
          ♪ <b>64%</b>
        </div>
        <div className="chip">
          {battery?.charging ? "⚡" : "▮"}{" "}
          <b>{battery ? `${Math.round(battery.level * 100)}%` : "AC"}</b>
        </div>
        <button className="chip" data-cal-btn title="Календарь" onClick={onToggleCalendar}>
          <b>{clock}</b>
        </button>
        <button className="chip" data-clip-btn title="Буфер обмена" onClick={onToggleClipboard}>
          <ClipboardIcon />
        </button>
        <button
          className="chip"
          data-qs-btn
          title="Быстрые настройки"
          onClick={onToggleQuickSettings}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <path d="M2 4h8M12 4h2M2 8h3M7 8h7M2 12h10M14 12h0" />
            <circle cx="10" cy="4" r="1.8" />
            <circle cx="5" cy="8" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
          </svg>
        </button>
      </div>
    </div>
  );
}
