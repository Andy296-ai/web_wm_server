import { addExecOnce, removeExecOnce } from "@webos-tide/shared";
import { useState } from "react";
import { APPS, BOOT_LAUNCHABLE_APP_IDS } from "../registry";
import { configStore } from "../../config/configStore";
import { useConfig } from "../../config/useConfig";
import type { AppId } from "../../wm/types";

/** Only `BOOT_LAUNCHABLE_APP_IDS` are offered — App.tsx's boot sequence silently ignores any
 * `exec-once` value outside that set (editor/pdf/media/photo need a file argument `exec-once`
 * can't supply), so offering them here would add an entry that quietly does nothing. */
export function AutostartTab() {
  const config = useConfig();
  const [toAdd, setToAdd] = useState<AppId>(BOOT_LAUNCHABLE_APP_IDS[0] as AppId);

  function remove(target: string): void {
    void configStore.applyText(removeExecOnce(configStore.getSnapshot().text, target));
  }

  function add(): void {
    void configStore.applyText(addExecOnce(configStore.getSnapshot().text, toAdd));
  }

  const labelFor = (target: string): string =>
    (BOOT_LAUNCHABLE_APP_IDS as readonly string[]).includes(target)
      ? APPS[target as AppId].title
      : target;

  return (
    <div className="s-tab">
      <p className="s-hint">
        Приложения, которые открываются автоматически при входе (<code>exec-once</code> в
        webos.conf).
      </p>
      <div className="s-list">
        {config.execs.map((target, i) => (
          <div className="s-list-row" key={`${target}-${i}`}>
            <span>{labelFor(target)}</span>
            {!(BOOT_LAUNCHABLE_APP_IDS as readonly string[]).includes(target) && (
              <span className="dim"> ({target}, неизвестное приложение — не запустится)</span>
            )}
            <button className="btn" onClick={() => remove(target)}>
              Убрать
            </button>
          </div>
        ))}
        {config.execs.length === 0 && <div className="s-list-row dim">Автозапуск не настроен</div>}
      </div>
      <div className="s-row">
        <select value={toAdd} onChange={(e) => setToAdd(e.target.value as AppId)}>
          {BOOT_LAUNCHABLE_APP_IDS.map((id) => (
            <option key={id} value={id}>
              {APPS[id].title}
            </option>
          ))}
        </select>
        <button className="btn acc" onClick={add}>
          Добавить
        </button>
      </div>
    </div>
  );
}
