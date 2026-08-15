import { useState, type KeyboardEvent } from "react";
import { configStore } from "../../config/configStore";
import { useConfig } from "../../config/useConfig";

export function WidgetsTab() {
  const config = useConfig();
  const [location, setLocation] = useState(config.widgets.weatherLocation);

  function commitLocation(): void {
    void configStore.patchValue("widgets:weather_location", location);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    e.stopPropagation();
    if (e.key === "Enter") e.currentTarget.blur();
  }

  return (
    <div className="s-tab">
      <div className="s-sec">Виджеты рабочего стола</div>
      <div className="q-row">
        <label>Показывать часы/погоду/статистику</label>
        <input
          type="checkbox"
          checked={config.widgets.enabled}
          onChange={(e) => void configStore.patchValue("widgets:enabled", String(e.target.checked))}
        />
      </div>

      <div className="s-sec">Погода</div>
      <p className="s-hint">
        Город для виджета погоды — данные берутся у Open-Meteo (без ключа API), кэшируются на
        сервере на 10 минут. Оставьте пустым, чтобы скрыть виджет погоды.
      </p>
      <div className="q-row">
        <label>Город</label>
        <input
          type="text"
          className="s-ext-input"
          value={location}
          placeholder="например, Москва"
          spellCheck={false}
          onChange={(e) => setLocation(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={commitLocation}
        />
      </div>
    </div>
  );
}
