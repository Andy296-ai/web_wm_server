import {
  applyThemeFile,
  DEFAULT_CONF,
  DEFAULT_WALLPAPERS,
  exportThemeFile,
  parseConf,
  parseThemeFile,
  setConfigValue,
  UI_FONTS,
  type UiFont,
  type Wallpaper,
} from "@webos-tide/shared";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { configStore } from "../config/configStore";
import { useConfig } from "../config/useConfig";
import { drawWallpaper } from "../lib/wallpaper";
import { notify } from "./notifications";

/** One representative accent per well-known, independently-published open-source palette —
 * not copied from Caelestia's bundled (GPLv3) scheme files, see docs/decisions.md. */
const THEME_PRESETS: Array<[string, string]> = [
  ["Catppuccin", "#cba6f7"],
  ["Nord", "#88c0d0"],
  ["Gruvbox", "#fe8019"],
  ["Dracula", "#bd93f9"],
  ["Tokyo Night", "#7aa2f7"],
  ["Rosé Pine", "#ea9a97"],
  ["Everforest", "#a7c080"],
  ["Solarized", "#268bd2"],
];

function hexToConfColor(hex: string, alpha = "ff"): string {
  return `rgba(${hex.slice(1)}${alpha})`;
}

// Short — the pill row is a fixed-width `flex: 1` layout shared with 2-4-option groups like
// theme (dark/light) or wallpaper fit (cover/contain/tile/center); "Space Grotesk"/"JetBrains
// Mono" at full length overflowed and wrapped inside their pill. Full names are still shown in
// the notify() toast on selection.
const UI_FONT_LABELS: Record<UiFont, string> = {
  grotesk: "Grotesk",
  unbounded: "Unbounded",
  mono: "Mono",
};
const UI_FONT_FULL_NAMES: Record<UiFont, string> = {
  grotesk: "Space Grotesk",
  unbounded: "Unbounded",
  mono: "JetBrains Mono",
};
/** Matches applyCssVars.ts's UI_FONT_STACKS — renders each pill in its own font as a live
 * preview, not just a plain label. */
const UI_FONT_PREVIEW_STACKS: Record<UiFont, string> = {
  grotesk: `"Space Grotesk", sans-serif`,
  unbounded: `"Unbounded", sans-serif`,
  mono: `"JetBrains Mono", ui-monospace, monospace`,
};

/** Best-effort inverse of `hexToConfColor`/`resolveConfig`'s color pipeline — `misc.accent` on
 * the resolved config is always a CSS `rgba(...)` string (see color.ts), never the original hex,
 * so displaying it in a hex input/native color swatch means parsing it back out. */
function rgbStringToHex(css: string): string {
  const m = css.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (!m) return "#43d9ad";
  const toHex = (n: string) =>
    Math.max(0, Math.min(255, Number(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(m[1] as string)}${toHex(m[2] as string)}${toHex(m[3] as string)}`;
}

const HEX_RE = /^#?([0-9a-fA-F]{6})$/;

function normalizeHex(raw: string): string | null {
  const m = raw.trim().match(HEX_RE);
  return m ? `#${(m[1] as string).toLowerCase()}` : null;
}

/**
 * Sets both the accent and the active-border gradient from one hex — the border keeps the
 * existing two-stop-gradient look (same hue, lower alpha on the second stop) rather than
 * collapsing to a flat color, matching what the old fixed swatches did.
 *
 * Both edits are folded into ONE PUT against the same base text, not two independent
 * `patch()` calls — `patchValue` reads `configStore`'s current text synchronously and only
 * updates the store once its PUT resolves, so two unawaited calls in a row both diff against
 * the SAME stale snapshot; whichever PUT's response lands last wins and silently discards the
 * other's edit. Reproduced this for real while verifying: accent kept reverting to `$accent`
 * because the border's PUT (computed from the pre-accent-change snapshot) landed second. See
 * docs/decisions.md.
 */
function applyAccent(hex: string): void {
  const withAccent = setConfigValue(
    configStore.getSnapshot().text,
    "misc:accent",
    hexToConfColor(hex),
  );
  const withBorder = setConfigValue(
    withAccent,
    "general:col.active_border",
    `${hexToConfColor(hex)} ${hexToConfColor(hex, "99")} 45deg`,
  );
  void configStore.applyText(withBorder);
}

function patch(path: string, value: string): void {
  void configStore.patchValue(path, value);
}

/**
 * "Import my Caelestia palette" — hits the live counterpart of `pnpm import:hypr`
 * (GET /api/theme/caelestia-scheme, same `importCaelestia` core) and applies just the
 * accent/border colors it found on top of the CURRENT config, rather than writing the whole
 * generated webos.conf the CLI produces (that would also silently replace binds/geometry the
 * user already has). Folds every found key into one setConfigValue chain + a single PUT, same
 * reasoning as `applyAccent`.
 */
async function importCaelestiaAccent(): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/theme/caelestia-scheme", { credentials: "include" });
  } catch {
    notify("Тема", "Не удалось связаться с сервером", "err");
    return;
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    notify("Тема", body.error ?? `Не удалось получить схему (HTTP ${res.status})`, "err");
    return;
  }
  const result = (await res.json()) as { text: string };
  const found = parseConf(result.text).flat;
  const accent = found["misc:accent"];
  if (!accent) {
    notify("Тема", "В ~/.config/hypr не найден акцент ($primary в scheme/current.conf)", "err");
    return;
  }

  let text = setConfigValue(configStore.getSnapshot().text, "misc:accent", accent);
  const activeBorder = found["general:col.active_border"];
  const inactiveBorder = found["general:col.inactive_border"];
  if (activeBorder) text = setConfigValue(text, "general:col.active_border", activeBorder);
  if (inactiveBorder) text = setConfigValue(text, "general:col.inactive_border", inactiveBorder);

  const applied = await configStore.applyText(text);
  if (applied.ok) notify("Тема", "Схема Caelestia импортирована");
  else notify("Тема", "Не удалось сохранить — проверьте webos.conf", "err");
}

/** Saves the current look (colors, chrome theme, decoration/blur, rounding — see
 * THEME_FILE_KEYS) as a standalone `.json` the user can back up or hand to another webOS Tide
 * install. Client-side only — no server round trip needed, the data is already in configStore. */
function exportThemeToFile(): void {
  const theme = exportThemeFile(configStore.getSnapshot().text);
  const blob = new Blob([JSON.stringify(theme, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "webos-theme.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  notify("Тема", "Файл темы сохранён");
}

/** Applies a `.json` produced by `exportThemeToFile` (from this or another install) on top of
 * the current config — same one-chain/one-PUT reasoning as `applyAccent`. */
async function importThemeFromFile(file: File): Promise<void> {
  const theme = parseThemeFile(await file.text());
  if (!theme) {
    notify("Тема", "Это не файл темы webOS Tide", "err");
    return;
  }
  const applied = await configStore.applyText(
    applyThemeFile(configStore.getSnapshot().text, theme),
  );
  if (applied.ok) {
    notify("Тема", theme.name ? `Тема «${theme.name}» импортирована` : "Тема импортирована");
  } else {
    notify("Тема", "Не удалось сохранить — проверьте webos.conf", "err");
  }
}

// Chromium-only, no lib.dom.d.ts typings yet — feature-detected before use.
interface EyeDropperApi {
  open: () => Promise<{ sRGBHex: string }>;
}
interface WindowWithEyeDropper extends Window {
  EyeDropper?: new () => EyeDropperApi;
}

function AccentPicker({ accent }: { accent: string }) {
  const resolvedHex = rgbStringToHex(accent);
  const [hexDraft, setHexDraft] = useState(resolvedHex);
  // Tracks the last `accent` a draft reset was based on — adjusted during render (React's own
  // documented pattern for "derive state from a changing prop, but allow a local override in
  // the meantime"), not an effect: only resync when the resolved config actually changed
  // (e.g. a preset click, or another client editing it), never on every keystroke's own
  // round-trip, which would otherwise fight typing a color still being corrected mid-edit.
  const [syncedAccent, setSyncedAccent] = useState(accent);
  if (accent !== syncedAccent) {
    setSyncedAccent(accent);
    setHexDraft(resolvedHex);
  }

  function commitDraft(): void {
    const normalized = normalizeHex(hexDraft);
    if (normalized) {
      applyAccent(normalized);
    } else {
      setHexDraft(resolvedHex); // invalid input — revert instead of silently keeping garbage
      notify("Акцент", `«${hexDraft}» — не похоже на #RRGGBB`, "err");
    }
  }

  async function pickWithEyeDropper(): Promise<void> {
    const Ctor = (window as WindowWithEyeDropper).EyeDropper;
    if (!Ctor) return;
    try {
      const result = await new Ctor().open();
      applyAccent(result.sRGBHex);
    } catch {
      // user cancelled the pick (Escape/click-away) — not an error
    }
  }

  const eyeDropperSupported = typeof (window as WindowWithEyeDropper).EyeDropper === "function";

  return (
    <div className="q-color-row">
      <input
        type="color"
        value={resolvedHex}
        onChange={(e) => applyAccent(e.target.value)}
        title="Выбрать цвет"
      />
      <input
        type="text"
        className="q-hex-input"
        value={hexDraft}
        spellCheck={false}
        onChange={(e) => setHexDraft(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commitDraft();
        }}
        onBlur={commitDraft}
      />
      {eyeDropperSupported && (
        <button
          className="btn"
          title="Пипетка (выбрать цвет с экрана)"
          onClick={() => void pickWithEyeDropper()}
        >
          🖉
        </button>
      )}
    </div>
  );
}

interface QRowProps {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
}

function QRow({ label, min, max, value, onChange }: QRowProps) {
  return (
    <div className="q-row">
      <label>{label}</label>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output>{value}</output>
    </div>
  );
}

function WallpaperThumb({
  name,
  active,
  accentRgb,
  onClick,
}: {
  name: Wallpaper;
  active: boolean;
  accentRgb: readonly [number, number, number];
  onClick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) drawWallpaper(ctx, 104, 68, name, 1.7, accentRgb);
  }, [name, accentRgb]);

  return (
    <button className={active ? "act" : ""} onClick={onClick}>
      <canvas ref={ref} width={104} height={68} />
      <span>{name}</span>
    </button>
  );
}

export interface AppearanceControlsProps {
  onOpenConf: () => void;
  /** Omitted when these controls are already rendered inside the Settings app itself (its
   * «Внешний вид» tab) — no point offering a button that reopens the window you're looking at. */
  onOpenSettings?: () => void;
}

/** Every "look" control — theme, layout, geometry, window opacity/blur, accent, wallpaper
 * (incl. slideshow), theme file export/import, config reset. Shared by the QuickSettings bar
 * popover and the Settings app's «Внешний вид» tab — one set of controls, two different chrome
 * wrappers around it (see docs/decisions.md). */
export function AppearanceControls({
  onOpenConf,
  onOpenSettings,
}: AppearanceControlsProps): ReactNode {
  const config = useConfig();
  const themeFileInputRef = useRef<HTMLInputElement>(null);

  async function handleThemeFileChange(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await importThemeFromFile(file);
  }

  return (
    <>
      <div className="q-sec">Тема</div>
      <div className="q-pills">
        {(["dark", "light"] as const).map((v) => (
          <button
            key={v}
            className={"q-p" + (config.general.theme === v ? " act" : "")}
            onClick={() => {
              patch("general:theme", v);
              notify("Тема", v === "light" ? "Светлая" : "Тёмная");
            }}
          >
            {v === "light" ? "Светлая" : "Тёмная"}
          </button>
        ))}
      </div>

      <div className="q-sec">Шрифт интерфейса</div>
      <div className="q-pills">
        {UI_FONTS.map((v) => (
          <button
            key={v}
            className={"q-p" + (config.misc.uiFont === v ? " act" : "")}
            style={{ fontFamily: UI_FONT_PREVIEW_STACKS[v] }}
            onClick={() => {
              patch("misc:ui_font", v);
              notify("Шрифт интерфейса", UI_FONT_FULL_NAMES[v]);
            }}
          >
            {UI_FONT_LABELS[v]}
          </button>
        ))}
      </div>

      <div className="q-sec">Раскладка</div>
      <div className="q-pills">
        {(["dwindle", "master"] as const).map((v) => (
          <button
            key={v}
            className={"q-p" + (config.general.layout === v ? " act" : "")}
            onClick={() => {
              patch("general:layout", v);
              notify("Раскладка", `layout = ${v}`);
            }}
          >
            {v}
          </button>
        ))}
      </div>

      <div className="q-sec">Геометрия</div>
      <QRow
        label="Скругление"
        min={0}
        max={24}
        value={config.general.rounding}
        onChange={(v) => patch("general:rounding", String(v))}
      />
      <QRow
        label="Рамка"
        min={0}
        max={6}
        value={config.general.borderSize}
        onChange={(v) => patch("general:border_size", String(v))}
      />
      <QRow
        label="gaps_in"
        min={0}
        max={24}
        value={config.general.gapsIn}
        onChange={(v) => patch("general:gaps_in", String(v))}
      />
      <QRow
        label="gaps_out"
        min={0}
        max={40}
        value={config.general.gapsOut}
        onChange={(v) => patch("general:gaps_out", String(v))}
      />

      <div className="q-sec">Окна</div>
      <QRow
        label="Размытие окон"
        min={0}
        max={14}
        value={config.decoration.blurSize}
        onChange={(v) => patch("decoration:blur:size", String(v))}
      />
      <QRow
        label="Неактив. %"
        min={40}
        max={100}
        value={Math.round(config.decoration.inactiveOpacity * 100)}
        onChange={(v) => patch("decoration:inactive_opacity", (v / 100).toFixed(2))}
      />
      <QRow
        label="Скорость аним."
        min={1}
        max={14}
        value={config.animations.speed}
        onChange={(v) => patch("animations:speed", String(v))}
      />

      <div className="q-sec">Акцент</div>
      <AccentPicker accent={config.misc.accent} />
      <div className="q-sw">
        {THEME_PRESETS.map(([name, hex]) => (
          <button
            key={hex}
            style={{ background: hex }}
            title={name}
            onClick={() => applyAccent(hex)}
          />
        ))}
      </div>
      <button
        className="btn"
        style={{ marginTop: 8, marginBottom: 4, width: "100%" }}
        onClick={() => void importCaelestiaAccent()}
      >
        Импортировать схему Caelestia
      </button>

      <div className="q-sec">Обои</div>
      <div className="q-wp">
        {DEFAULT_WALLPAPERS.map((name) => (
          <WallpaperThumb
            key={name}
            name={name}
            active={
              !config.misc.wallpaperImage &&
              !config.misc.slideshowEnabled &&
              config.misc.wallpaper === name
            }
            accentRgb={config.misc.accentRgb}
            onClick={() => {
              patch("misc:wallpaper", name);
              // Switching to a procedural pattern only has an effect once any picture/slideshow
              // wallpaper is cleared — Wallpaper.tsx prefers those whenever they're active.
              if (config.misc.wallpaperImage) patch("misc:wallpaper_image", "");
              if (config.misc.slideshowEnabled) patch("misc:slideshow_enabled", "false");
              notify("Обои", name);
            }}
          />
        ))}
      </div>

      {config.misc.slideshowDir && (
        <div className="q-row">
          <label>Слайд-шоу из «{config.misc.slideshowDir}»</label>
          <input
            type="checkbox"
            checked={config.misc.slideshowEnabled}
            onChange={(e) => patch("misc:slideshow_enabled", String(e.target.checked))}
          />
        </div>
      )}
      {config.misc.slideshowEnabled && (
        <QRow
          label="Интервал, с"
          min={3}
          max={300}
          value={config.misc.slideshowIntervalSec}
          onChange={(v) => patch("misc:slideshow_interval", String(v))}
        />
      )}

      {(config.misc.wallpaperImage || config.misc.slideshowEnabled) && (
        <>
          {config.misc.wallpaperImage && !config.misc.slideshowEnabled && (
            <div className="q-row">
              <label>Картинка</label>
              <output
                style={{
                  flex: 1,
                  textAlign: "right",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {config.misc.wallpaperImage.split("/").pop()}
              </output>
            </div>
          )}
          <div className="q-pills">
            {(["cover", "contain", "tile", "center"] as const).map((fit) => (
              <button
                key={fit}
                className={"q-p" + (config.misc.wallpaperFit === fit ? " act" : "")}
                onClick={() => patch("misc:wallpaper_fit", fit)}
              >
                {fit}
              </button>
            ))}
          </div>
          <QRow
            label="Размытие обоев"
            min={0}
            max={40}
            value={config.misc.wallpaperBlur}
            onChange={(v) => patch("misc:wallpaper_blur", String(v))}
          />
          <QRow
            label="Затемнение %"
            min={0}
            max={100}
            value={Math.round(config.misc.wallpaperDim * 100)}
            onChange={(v) => patch("misc:wallpaper_dim", (v / 100).toFixed(2))}
          />
        </>
      )}

      <div className="q-sec">Тема — файл</div>
      <div className="q-foot">
        <button className="btn" onClick={exportThemeToFile}>
          Экспорт
        </button>
        <button className="btn" onClick={() => themeFileInputRef.current?.click()}>
          Импорт
        </button>
        <input
          ref={themeFileInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: "none" }}
          onChange={(e) => void handleThemeFileChange(e)}
        />
      </div>

      {onOpenSettings && (
        <div className="q-foot">
          <button className="btn acc" style={{ flex: 1 }} onClick={onOpenSettings}>
            Все настройки ↗
          </button>
        </div>
      )}

      <div className="q-foot">
        <button
          className="btn"
          onClick={() => {
            void configStore.applyText(DEFAULT_CONF).then((res) => {
              if (res.ok) notify("Конфигурация", "Сброс к заводскому webos.conf");
            });
          }}
        >
          Сброс конфига
        </button>
        <button className="btn acc" onClick={onOpenConf}>
          webos.conf ↗
        </button>
      </div>
    </>
  );
}
