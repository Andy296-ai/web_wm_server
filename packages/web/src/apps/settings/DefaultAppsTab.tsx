import { useState, type KeyboardEvent } from "react";
import { configStore } from "../../config/configStore";
import { useConfig } from "../../config/useConfig";

interface Category {
  key: "pdf_ext" | "audio_ext" | "video_ext" | "image_ext";
  label: string;
  app: string;
  extField: "pdfExt" | "audioExt" | "videoExt" | "imageExt";
}

const CATEGORIES: Category[] = [
  { key: "pdf_ext", label: "PDF", app: "PDF", extField: "pdfExt" },
  { key: "audio_ext", label: "Аудио", app: "Медиа", extField: "audioExt" },
  { key: "video_ext", label: "Видео", app: "Медиа", extField: "videoExt" },
  { key: "image_ext", label: "Изображения", app: "Фото", extField: "imageExt" },
];

function ExtRow({ cat, current }: { cat: Category; current: readonly string[] }) {
  const [draft, setDraft] = useState(current.join(", "));
  const [synced, setSynced] = useState(current);
  if (current !== synced) {
    setSynced(current);
    setDraft(current.join(", "));
  }

  function commit(): void {
    void configStore.patchValue(`apps:${cat.key}`, draft);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    e.stopPropagation();
    if (e.key === "Enter") e.currentTarget.blur();
  }

  return (
    <div className="s-row">
      <div className="s-row-label">
        <b>{cat.label}</b>
        <span className="dim"> → {cat.app}</span>
      </div>
      <input
        className="s-ext-input"
        value={draft}
        spellCheck={false}
        placeholder="расширения через запятую"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={commit}
      />
    </div>
  );
}

/**
 * There's exactly one viewer/player per file category in this desktop (see `AppsConfig` in
 * shared/config/types.ts), so there's no competing-app CHOICE to offer here — what's genuinely
 * configurable is which extensions belong to which category. Backs Files.tsx's `appForFile`/
 * `rowIcon` directly (`config.apps.*`), so editing here changes real double-click/icon behavior.
 */
export function DefaultAppsTab() {
  const config = useConfig();

  return (
    <div className="s-tab">
      <p className="s-hint">
        Какие расширения открываются каким приложением. Плеер и просмотрщик тут по одному на
        категорию — настраивается набор расширений, а не выбор программы.
      </p>
      {CATEGORIES.map((cat) => (
        <ExtRow key={cat.key} cat={cat} current={config.apps[cat.extField]} />
      ))}
    </div>
  );
}
