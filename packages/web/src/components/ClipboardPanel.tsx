import { useSyncExternalStore } from "react";
import { clipboardStore } from "../lib/clipboardStore";
import { notify } from "./notifications";

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function preview(text: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > 80 ? `${oneLine.slice(0, 80)}…` : oneLine;
}

export function ClipboardPanel() {
  const entries = useSyncExternalStore(clipboardStore.subscribe, clipboardStore.getSnapshot);

  async function copyAgain(id: string): Promise<void> {
    try {
      await clipboardStore.recopy(id);
      notify("Буфер обмена", "Скопировано");
    } catch {
      notify("Буфер обмена", "Не удалось скопировать — нет доступа к буферу", "err");
    }
  }

  return (
    <div id="clip">
      <div className="c-hd">
        <b>Буфер обмена</b>
        {entries.length > 0 && (
          <button className="clip-clear" onClick={() => clipboardStore.clear()}>
            очистить
          </button>
        )}
      </div>
      <div id="clipList">
        {entries.length === 0 && <div className="clip-empty">история пуста</div>}
        {entries.map((entry) => (
          <div key={entry.id} className="clip-it" onClick={() => void copyAgain(entry.id)}>
            <span className="clip-tx">
              <span className="clip-preview">{preview(entry.text)}</span>
              <span className="clip-meta">
                {entry.source === "osc52" ? "терминал (OSC 52)" : "копия"} · {formatTime(entry.ts)}
              </span>
            </span>
            <button
              className="clip-rm"
              title="Удалить из истории"
              onClick={(e) => {
                e.stopPropagation();
                clipboardStore.removeEntry(entry.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
