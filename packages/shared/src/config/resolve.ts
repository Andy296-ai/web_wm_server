import { colorToRgb, parseBorder, parseColor } from "./color.js";
import { DEFAULT_WEBOS_CONFIG } from "./defaults.js";
import {
  DEFAULT_WALLPAPERS,
  UI_FONTS,
  WALLPAPER_FITS,
  type ModKey,
  type ParsedConf,
  type Theme,
  type UiFont,
  type Wallpaper,
  type WallpaperFit,
  type WebosConfig,
} from "./types.js";

const MOD_KEYS: readonly ModKey[] = ["super", "ctrl+alt", "leader"];

function modKey(raw: string | undefined, fallback: ModKey): ModKey {
  const lower = raw?.trim().toLowerCase();
  return (MOD_KEYS as readonly string[]).includes(lower ?? "") ? (lower as ModKey) : fallback;
}

function theme(raw: string | undefined, fallback: Theme): Theme {
  const lower = raw?.trim().toLowerCase();
  return lower === "light" ? "light" : lower === "dark" ? "dark" : fallback;
}

function wallpaperFit(raw: string | undefined, fallback: WallpaperFit): WallpaperFit {
  const lower = raw?.trim().toLowerCase();
  return (WALLPAPER_FITS as readonly string[]).includes(lower ?? "")
    ? (lower as WallpaperFit)
    : fallback;
}

function uiFont(raw: string | undefined, fallback: UiFont): UiFont {
  const lower = raw?.trim().toLowerCase();
  return (UI_FONTS as readonly string[]).includes(lower ?? "") ? (lower as UiFont) : fallback;
}

/** Comma-separated extension list, e.g. `mp3,flac, wav` -> ["mp3", "flac", "wav"] — trimmed,
 * lowercased, empty entries dropped. Falls back to the default list when the key is unset or
 * resolves to nothing usable (not to an empty array, which would mean "no extension opens this
 * app at all"). */
function extList(raw: string | undefined, fallback: readonly string[]): readonly string[] {
  if (raw === undefined) return fallback;
  const list = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 ? list : fallback;
}

/** Same comma-splitting as `extList`, but an explicit empty value is kept as `[]` rather than
 * falling back to the default — unlike an extension list (empty would mean "no file opens this
 * app," clearly not intended), an empty dock is a normal, deliberate choice. */
function commaList(raw: string | undefined, fallback: readonly string[]): readonly string[] {
  if (raw === undefined) return fallback;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function num(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const n = parseFloat(raw);
  return Number.isNaN(n) ? fallback : n;
}

function bool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  return raw !== "false";
}

/** Turns the flat "section:key" map from `parseConf` into a typed, defaulted WebosConfig. */
export function resolveConfig(parsed: ParsedConf): WebosConfig {
  const get = (path: string): string | undefined => parsed.flat[path];
  const d = DEFAULT_WEBOS_CONFIG;

  const layoutRaw = (get("general:layout") ?? d.general.layout).toLowerCase();
  const layout = layoutRaw === "master" ? "master" : "dwindle";

  const border = parseBorder(get("general:col.active_border"));
  const activeBorder = border
    ? border.kind === "gradient"
      ? border.css
      : `linear-gradient(0deg, ${border.color}, ${border.color})`
    : d.general.activeBorder;
  const inactiveBorder = parseColor(get("general:col.inactive_border")) ?? d.general.inactiveBorder;

  const wallpaperRaw = (get("misc:wallpaper") ?? d.misc.wallpaper).toLowerCase() as Wallpaper;
  const wallpaper = DEFAULT_WALLPAPERS.includes(wallpaperRaw) ? wallpaperRaw : "waves";

  const accent = parseColor(get("misc:accent")) ?? d.misc.accent;
  const accentRgb = colorToRgb(get("misc:accent")) ?? d.misc.accentRgb;

  return {
    general: {
      layout,
      gapsIn: Math.max(0, num(get("general:gaps_in"), d.general.gapsIn)),
      gapsOut: Math.max(0, num(get("general:gaps_out"), d.general.gapsOut)),
      borderSize: Math.max(0, num(get("general:border_size"), d.general.borderSize)),
      rounding: Math.max(0, num(get("general:rounding"), d.general.rounding)),
      activeBorder,
      inactiveBorder,
      modKey: modKey(get("general:mod_key"), d.general.modKey),
      theme: theme(get("general:theme"), d.general.theme),
    },
    decoration: {
      windowBg: parseColor(get("decoration:window_bg")) ?? d.decoration.windowBg,
      activeOpacity: clamp(num(get("decoration:active_opacity"), d.decoration.activeOpacity), 0, 1),
      inactiveOpacity: clamp(
        num(get("decoration:inactive_opacity"), d.decoration.inactiveOpacity),
        0,
        1,
      ),
      blurEnabled: bool(get("decoration:blur:enabled"), d.decoration.blurEnabled),
      blurSize: Math.max(0, num(get("decoration:blur:size"), d.decoration.blurSize)),
    },
    animations: {
      enabled: bool(get("animations:enabled"), d.animations.enabled),
      speed: Math.max(0, num(get("animations:speed"), d.animations.speed)),
    },
    misc: {
      wallpaper,
      wallpaperImage: get("misc:wallpaper_image") ?? d.misc.wallpaperImage,
      wallpaperFit: wallpaperFit(get("misc:wallpaper_fit"), d.misc.wallpaperFit),
      wallpaperBlur: clamp(num(get("misc:wallpaper_blur"), d.misc.wallpaperBlur), 0, 40),
      wallpaperDim: clamp(num(get("misc:wallpaper_dim"), d.misc.wallpaperDim), 0, 1),
      slideshowEnabled: bool(get("misc:slideshow_enabled"), d.misc.slideshowEnabled),
      slideshowDir: get("misc:slideshow_dir") ?? d.misc.slideshowDir,
      slideshowIntervalSec: clamp(
        num(get("misc:slideshow_interval"), d.misc.slideshowIntervalSec),
        3,
        3600,
      ),
      accent,
      accentRgb,
      hostname: get("misc:hostname") ?? d.misc.hostname,
      uiFont: uiFont(get("misc:ui_font"), d.misc.uiFont),
    },
    apps: {
      pdfExt: extList(get("apps:pdf_ext"), d.apps.pdfExt),
      audioExt: extList(get("apps:audio_ext"), d.apps.audioExt),
      videoExt: extList(get("apps:video_ext"), d.apps.videoExt),
      imageExt: extList(get("apps:image_ext"), d.apps.imageExt),
    },
    dock: {
      enabled: bool(get("dock:enabled"), d.dock.enabled),
      apps: commaList(get("dock:apps"), d.dock.apps),
    },
    widgets: {
      enabled: bool(get("widgets:enabled"), d.widgets.enabled),
      weatherLocation: get("widgets:weather_location") ?? d.widgets.weatherLocation,
    },
    binds: parsed.binds,
    execs: parsed.execs,
  };
}
