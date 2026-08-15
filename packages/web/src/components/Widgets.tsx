import type { WeatherResponse } from "@webos-tide/shared";
import { useEffect, useState, useSyncExternalStore } from "react";
import { sysmonStore } from "../apps/sysmonStore";
import { useConfig } from "../config/useConfig";
import { WeatherApiError, getWeather } from "../lib/weatherApi";

const WEATHER_REFRESH_MS = 10 * 60 * 1000;

function ClockWidget() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="wdg wdg-clock">
      <div className="wdg-time">{now.toLocaleTimeString("ru-RU", { hour12: false })}</div>
      <div className="wdg-date">
        {now.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" })}
      </div>
    </div>
  );
}

function WeatherWidget({ location }: { location: string }) {
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "ok"; data: WeatherResponse } | { kind: "error"; message: string }
  >({ kind: "loading" });

  useEffect(() => {
    if (!location) return;
    let cancelled = false;
    function load(): void {
      setState((s) => (s.kind === "ok" ? s : { kind: "loading" }));
      getWeather(location)
        .then((data) => {
          if (!cancelled) setState({ kind: "ok", data });
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const message = err instanceof WeatherApiError ? err.message : "ошибка сети";
          setState({ kind: "error", message });
        });
    }
    load();
    const t = setInterval(load, WEATHER_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [location]);

  if (!location) {
    return (
      <div className="wdg wdg-weather wdg-hint">Погода: укажите город в Настройках → Виджеты</div>
    );
  }

  return (
    <div className="wdg wdg-weather">
      {state.kind === "loading" && <span className="wdg-dim">загрузка погоды…</span>}
      {state.kind === "error" && <span className="wdg-dim">погода: {state.message}</span>}
      {state.kind === "ok" && (
        <>
          <div className="wdg-temp">{Math.round(state.data.tempC)}°C</div>
          <div className="wdg-wdesc">
            {state.data.description} · {state.data.locationName}
          </div>
        </>
      )}
    </div>
  );
}

function StatsWidget() {
  useEffect(() => sysmonStore.acquire(), []);
  const state = useSyncExternalStore(sysmonStore.subscribe, sysmonStore.getSnapshot);
  const memPercent = state.memTotalKb > 0 ? (state.memUsedKb / state.memTotalKb) * 100 : 0;

  if (!state.connected) return null;

  return (
    <div className="wdg wdg-stats">
      <div className="wdg-stat-row">
        <span>CPU</span>
        <div className="wdg-bar">
          <div className="wdg-bar-fill" style={{ width: `${Math.min(100, state.cpuPercent)}%` }} />
        </div>
        <b>{state.cpuPercent.toFixed(0)}%</b>
      </div>
      <div className="wdg-stat-row">
        <span>RAM</span>
        <div className="wdg-bar">
          <div className="wdg-bar-fill" style={{ width: `${Math.min(100, memPercent)}%` }} />
        </div>
        <b>{memPercent.toFixed(0)}%</b>
      </div>
    </div>
  );
}

/** Always-visible desktop overlay widgets (clock/weather/stats) — sits between the wallpaper and
 * the window layer in z-order, so windows tiled or floated over that corner naturally cover it,
 * the same way conky/eww desktop widgets behave on a real Linux desktop. See docs/decisions.md. */
export function Widgets() {
  const config = useConfig();
  if (!config.widgets.enabled) return null;

  return (
    <div id="widgets">
      <ClockWidget />
      <WeatherWidget location={config.widgets.weatherLocation} />
      <StatsWidget />
    </div>
  );
}
