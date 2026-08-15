export interface ConfigError {
  line: number;
  message: string;
}

export interface Bind {
  /** SUPER */
  s: boolean;
  /** CTRL */
  c: boolean;
  /** ALT */
  a: boolean;
  /** SHIFT */
  h: boolean;
  key: string;
  action: string;
  arg: string;
}

/** Flat "section:key" -> raw string value, plus collected binds/exec-once and parse errors. */
export interface ParsedConf {
  flat: Record<string, string>;
  binds: Bind[];
  execs: string[];
  errors: ConfigError[];
}

export type Layout = "dwindle" | "master";

/** Which physical key(s) the WM engine treats as logical SUPER for keybind matching:
 * - `super` — only the real Meta/Super/Win key (`KeyboardEvent.metaKey`). Most browsers/OSes
 *   intercept it outside a captured (fullscreen + Keyboard Lock) window, so binds go dead there.
 * - `ctrl+alt` (default) — physical Ctrl+Alt doubles as logical SUPER while not captured (the
 *   OS never reserves that combo), and defers to the real Super key once Keyboard Lock is
 *   granted (fullscreen). See docs/decisions.md.
 * - `leader` — Ctrl+Space arms a one-shot prefix; the next keypress is looked up as if SUPER
 *   were held, instead of remapping any chord. Doesn't touch direct Ctrl/Alt/Super combos at
 *   all, unlike `ctrl+alt`.
 */
export type ModKey = "super" | "ctrl+alt" | "leader";

/** Base chrome palette (bar/panels/text/borders) — applied as a `data-theme` attribute on
 * `<html>`, read by App.css's `:root[data-theme="light"]` block. Independent of `misc.accent`/
 * `decoration.windowBg` (already separately user-configurable) — this only swaps the fixed
 * surrounding-UI tokens. */
export type Theme = "dark" | "light";

export interface GeneralConfig {
  layout: Layout;
  gapsIn: number;
  gapsOut: number;
  borderSize: number;
  rounding: number;
  /** CSS color or gradient (`linear-gradient(...)`) string, ready to use. */
  activeBorder: string;
  inactiveBorder: string;
  modKey: ModKey;
  theme: Theme;
}

export interface DecorationConfig {
  windowBg: string;
  activeOpacity: number;
  inactiveOpacity: number;
  blurEnabled: boolean;
  blurSize: number;
}

export interface AnimationsConfig {
  enabled: boolean;
  speed: number;
}

export type Wallpaper = "waves" | "grid" | "peaks" | "dots" | "flat";

export const DEFAULT_WALLPAPERS: readonly Wallpaper[] = ["waves", "grid", "peaks", "dots", "flat"];

/** How a raster wallpaper image fills the screen — the same four modes real desktop
 * environments offer, applied via CSS `background-size`/`background-repeat`. */
export type WallpaperFit = "cover" | "contain" | "tile" | "center";

export const WALLPAPER_FITS: readonly WallpaperFit[] = ["cover", "contain", "tile", "center"];

/** The interface's general-purpose typeface (CSS var `--body`, used for almost all UI text —
 * bar, buttons, window chrome, settings). `--mono` (terminal/code) and `--disp` (boot-screen/
 * brand headings) stay fixed to JetBrains Mono/Unbounded regardless of this choice — switching
 * those away would break monospace alignment or brand identity, not something a "pick your UI
 * font" control should touch. All three fonts are already loaded (see index.html), so switching
 * is instant, no extra network fetch. See docs/decisions.md. */
export type UiFont = "grotesk" | "unbounded" | "mono";

export const UI_FONTS: readonly UiFont[] = ["grotesk", "unbounded", "mono"];

export interface MiscConfig {
  /** Procedural pattern name — only rendered when `wallpaperImage` is empty. */
  wallpaper: Wallpaper;
  /** FS-jail-relative path to a raster image; "" falls back to the procedural `wallpaper`. */
  wallpaperImage: string;
  wallpaperFit: WallpaperFit;
  /** CSS blur radius in px, 0 = off. */
  wallpaperBlur: number;
  /** Dark overlay opacity 0-1, 0 = off. */
  wallpaperDim: number;
  /** Rotate through every image in `slideshowDir` every `slideshowIntervalSec`, instead of a
   * fixed `wallpaperImage` — client-side only (see docs/decisions.md), fit/blur/dim still apply. */
  slideshowEnabled: boolean;
  /** FS-jail-relative directory to rotate images from. */
  slideshowDir: string;
  slideshowIntervalSec: number;
  /** CSS color string. */
  accent: string;
  /** [r,g,b] for canvas-based wallpaper rendering. */
  accentRgb: [number, number, number];
  hostname: string;
  uiFont: UiFont;
}

/** Which file extension opens which of Files.tsx's fixed set of viewer/player apps — the "default
 * applications" a desktop settings panel usually exposes. There's exactly one app per category
 * (no PDF-viewer choice, no video-player choice), so this only lets the user reclassify which
 * extensions belong to which category (e.g. treat `.log` as an image? no — but add an unusual
 * audio extension), not pick between competing apps. Comma-separated in the conf file. */
export interface AppsConfig {
  pdfExt: readonly string[];
  audioExt: readonly string[];
  videoExt: readonly string[];
  imageExt: readonly string[];
}

/** Pinned-apps dock. `apps` are AppId strings, but `packages/shared` doesn't know the concrete
 * AppId union (that's a web-package-only concept, same reason `WebosConfig.execs` is untyped
 * `string[]` rather than `AppId[]`) — the web layer filters against its own known app ids when
 * consuming this, same pattern `App.tsx`'s boot sequence already uses for `execs`. */
export interface DockConfig {
  enabled: boolean;
  apps: readonly string[];
}

/** Desktop overlay widgets (clock/weather/system stats), always visible on empty desktop area,
 * covered by windows placed over them — see docs/decisions.md. `weatherLocation` is a free-text
 * place name geocoded server-side (empty string = not configured, widget shows a hint instead of
 * fake/last-known data). */
export interface WidgetsConfig {
  enabled: boolean;
  weatherLocation: string;
}

export interface WebosConfig {
  general: GeneralConfig;
  decoration: DecorationConfig;
  animations: AnimationsConfig;
  misc: MiscConfig;
  apps: AppsConfig;
  dock: DockConfig;
  widgets: WidgetsConfig;
  binds: Bind[];
  execs: string[];
}
