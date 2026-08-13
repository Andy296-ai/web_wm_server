import { useState } from "react";

const STORAGE_KEY = "webos.notes";
const DEFAULT_NOTES = `# webOS Tide
Этот десктоп настраивается текстовым файлом webos.conf — как Hyprland.

Попробуй:
- SUPER+Space — лаунчер
- SUPER+R     — редактор конфига
- поменяй rounding или gaps в быстрых настройках (иконка в баре)`;

export function Notes() {
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) ?? DEFAULT_NOTES;
    } catch {
      return DEFAULT_NOTES;
    }
  });

  return (
    <div className="notes">
      <textarea
        spellCheck={false}
        placeholder="Заметки сохраняются автоматически…"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            localStorage.setItem(STORAGE_KEY, e.target.value);
          } catch {
            // localStorage unavailable (private mode etc) — notes just won't persist
          }
        }}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <div className="n-st">
        <span>scratch.md</span>
        <span>сохранено ✓</span>
      </div>
    </div>
  );
}
