import { addBind, removeBindAt, type Bind, type BindInput } from "@webos-tide/shared";
import { useEffect, useState } from "react";
import { notify } from "../../components/notifications";
import { configStore } from "../../config/configStore";
import { useConfig } from "../../config/useConfig";
import { modsFromEvent, normKey, type ModState } from "../../wm/keybinds";
import { APPS, BOOT_LAUNCHABLE_APP_IDS } from "../registry";
import type { AppId } from "../../wm/types";

/** `SUPER+SHIFT` etc, in the order the bar/launcher/About cheat-sheet already use. */
function formatMods(mods: { s: boolean; c: boolean; a: boolean; h: boolean }): string {
  const parts: string[] = [];
  if (mods.s) parts.push("SUPER");
  if (mods.c) parts.push("CTRL");
  if (mods.a) parts.push("ALT");
  if (mods.h) parts.push("SHIFT");
  return parts.join("+");
}

type ArgKind = "none" | "app" | "dir" | "ws";
interface ActionDef {
  value: string;
  label: string;
  argKind: ArgKind;
}

/** Exactly the actions `keybindEngine.ts`'s `runBind` dispatches — offering anything else would
 * add a bind that silently does nothing when pressed. */
const ACTIONS: ActionDef[] = [
  { value: "exec", label: "Открыть приложение", argKind: "app" },
  { value: "launcher", label: "Лаунчер", argKind: "none" },
  { value: "killactive", label: "Закрыть окно", argKind: "none" },
  { value: "togglefloating", label: "Float / тайл", argKind: "none" },
  { value: "fullscreen", label: "Полный экран", argKind: "none" },
  { value: "workspace", label: "Переключить воркспейс", argKind: "ws" },
  { value: "movetoworkspace", label: "Перенести окно на воркспейс", argKind: "ws" },
  { value: "focus", label: "Фокус", argKind: "dir" },
  { value: "swap", label: "Поменять местами", argKind: "dir" },
  { value: "resize", label: "Размер", argKind: "dir" },
  { value: "cyclefocus", label: "Цикл окон", argKind: "none" },
  { value: "wallpaper", label: "Следующие обои", argKind: "none" },
  { value: "reload", label: "Перезагрузить конфиг", argKind: "none" },
  { value: "exit", label: "Выход", argKind: "none" },
];
const DIRS: Array<[string, string]> = [
  ["l", "Влево"],
  ["r", "Вправо"],
  ["u", "Вверх"],
  ["d", "Вниз"],
];
const WORKSPACES = Array.from({ length: 10 }, (_, i) => String(i + 1));

const MODIFIER_KEYS = new Set(["Control", "Alt", "Shift", "Meta"]);

function defaultArg(argKind: ArgKind): string {
  switch (argKind) {
    case "app":
      return BOOT_LAUNCHABLE_APP_IDS[0] as string;
    case "dir":
      return "l";
    case "ws":
      return "1";
    case "none":
      return "";
  }
}

function AddBindForm({ existing }: { existing: readonly Bind[] }) {
  const config = useConfig();
  const [capturing, setCapturing] = useState(false);
  const [captured, setCaptured] = useState<{ mods: ModState; key: string } | null>(null);
  const [action, setAction] = useState<ActionDef>(ACTIONS[0] as ActionDef);
  const [arg, setArg] = useState(defaultArg((ACTIONS[0] as ActionDef).argKind));

  useEffect(() => {
    if (!capturing) return;
    function onKeyDown(e: KeyboardEvent): void {
      if (MODIFIER_KEYS.has(e.key)) return; // holding Ctrl/Alt/Shift/Meta alone — keep listening
      e.preventDefault();
      e.stopPropagation();
      setCaptured({ mods: modsFromEvent(e, config.general.modKey), key: normKey(e) });
      setCapturing(false);
    }
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [capturing, config.general.modKey]);

  function pickAction(value: string): void {
    const def = ACTIONS.find((a) => a.value === value) ?? (ACTIONS[0] as ActionDef);
    setAction(def);
    setArg(def.value === "wallpaper" ? "next" : defaultArg(def.argKind));
  }

  const conflict = captured
    ? existing.findIndex(
        (b) =>
          b.s === captured.mods.s &&
          b.c === captured.mods.c &&
          b.a === captured.mods.a &&
          b.h === captured.mods.h &&
          b.key === captured.key,
      )
    : -1;

  function commit(): void {
    if (!captured) return;
    const bind: BindInput = {
      ...captured.mods,
      key: captured.key,
      action: action.value,
      arg: action.value === "wallpaper" ? "next" : arg,
    };
    let text = configStore.getSnapshot().text;
    if (conflict >= 0) text = removeBindAt(text, conflict);
    text = addBind(text, bind);
    void configStore.applyText(text).then((res) => {
      if (!res.ok) {
        notify("Клавиши", "Не удалось сохранить — проверьте webos.conf", "err");
        return;
      }
      notify(
        "Клавиши",
        conflict >= 0
          ? `${formatMods(captured.mods) || "—"}+${captured.key} переназначено`
          : `${formatMods(captured.mods) || "—"}+${captured.key} добавлено`,
      );
      setCaptured(null);
    });
  }

  return (
    <div className="kb-add">
      <div className="s-sec">Новая привязка</div>
      <div className="s-row">
        <button className={"btn" + (capturing ? " acc" : "")} onClick={() => setCapturing(true)}>
          {capturing ? "Нажмите комбинацию…" : "Записать комбинацию"}
        </button>
        {captured && (
          <span className="kb-combo">
            <kbd>{formatMods(captured.mods) || "—"}</kbd>
            <kbd>{captured.key}</kbd>
          </span>
        )}
      </div>

      {captured && (
        <>
          {conflict >= 0 && (
            <p className="s-hint" style={{ color: "var(--amber)" }}>
              Уже занято действием «{existing[conflict]?.action}» — добавление заменит старую
              привязку.
            </p>
          )}
          <div className="s-row">
            <select value={action.value} onChange={(e) => pickAction(e.target.value)}>
              {ACTIONS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
            {action.argKind === "app" && (
              <select value={arg} onChange={(e) => setArg(e.target.value)}>
                {BOOT_LAUNCHABLE_APP_IDS.map((id) => (
                  <option key={id} value={id}>
                    {APPS[id as AppId].title}
                  </option>
                ))}
              </select>
            )}
            {action.argKind === "dir" && (
              <select value={arg} onChange={(e) => setArg(e.target.value)}>
                {DIRS.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            )}
            {action.argKind === "ws" && (
              <select value={arg} onChange={(e) => setArg(e.target.value)}>
                {WORKSPACES.map((v) => (
                  <option key={v} value={v}>
                    Воркспейс {v}
                  </option>
                ))}
              </select>
            )}
            <button className="btn acc" onClick={commit}>
              {conflict >= 0 ? "Заменить" : "Добавить"}
            </button>
            <button className="btn" onClick={() => setCaptured(null)}>
              Отмена
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Lists exactly what's live in `config.binds` (not a hardcoded default list like `About.tsx`'s
 * cheat-sheet, which drifts the moment someone edits webos.conf by hand), with remove buttons and
 * a capture-combo-then-pick-action add flow. Editing an existing bind's action is remove-then-
 * re-add rather than an in-place editor — same end result, no extra UI surface. */
export function KeybindsTab() {
  const config = useConfig();

  function remove(index: number): void {
    void configStore.applyText(removeBindAt(configStore.getSnapshot().text, index));
  }

  return (
    <div className="kb-tab">
      <p className="s-hint">{config.binds.length} привязок, как сейчас разобраны из webos.conf.</p>
      <div className="kb-table">
        <div className="kb-row kb-head">
          <span>Комбинация</span>
          <span>Действие</span>
          <span>Аргумент</span>
          <span />
        </div>
        {config.binds.map((bind, i) => (
          <div className="kb-row" key={i}>
            <span className="kb-combo">
              <kbd>{formatMods(bind) || "—"}</kbd>
              <kbd>{bind.key}</kbd>
            </span>
            <span>{bind.action}</span>
            <span className="dim">{bind.arg || "—"}</span>
            <button className="btn" onClick={() => remove(i)}>
              Убрать
            </button>
          </div>
        ))}
        {config.binds.length === 0 && <div className="kb-row dim">Нет привязок в webos.conf</div>}
      </div>
      <AddBindForm existing={config.binds} />
    </div>
  );
}
