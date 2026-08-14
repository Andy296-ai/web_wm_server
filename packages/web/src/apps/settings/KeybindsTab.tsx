import type { Bind } from "@webos-tide/shared";
import { useConfig } from "../../config/useConfig";

/** `SUPER+SHIFT` etc, in the order the bar/launcher/About cheat-sheet already use. */
function formatMods(bind: Bind): string {
  const parts: string[] = [];
  if (bind.s) parts.push("SUPER");
  if (bind.c) parts.push("CTRL");
  if (bind.a) parts.push("ALT");
  if (bind.h) parts.push("SHIFT");
  return parts.join("+");
}

/**
 * Read-only for now — lists exactly what's live in `config.binds`, unlike `About.tsx`'s
 * cheat-sheet (a hardcoded list of the DEFAULT bindings, which drifts the moment someone edits
 * webos.conf). A press-combo-capture editor lands as a follow-up stage; see docs/decisions.md.
 */
export function KeybindsTab() {
  const config = useConfig();

  return (
    <div className="kb-tab">
      <p className="s-hint">
        {config.binds.length} привязок, как сейчас разобраны из <b>webos.conf</b>. Изменить — через
        редактор конфига (кнопка внизу «Внешнего вида» или SUPER+R).
      </p>
      <div className="kb-table">
        <div className="kb-row kb-head">
          <span>Комбинация</span>
          <span>Действие</span>
          <span>Аргумент</span>
        </div>
        {config.binds.map((bind, i) => (
          <div className="kb-row" key={i}>
            <span className="kb-combo">
              <kbd>{formatMods(bind) || "—"}</kbd>
              <kbd>{bind.key}</kbd>
            </span>
            <span>{bind.action}</span>
            <span className="dim">{bind.arg || "—"}</span>
          </div>
        ))}
        {config.binds.length === 0 && <div className="kb-row dim">Нет привязок в webos.conf</div>}
      </div>
    </div>
  );
}
