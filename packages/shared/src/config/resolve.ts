import { colorToRgb, parseBorder, parseColor } from "./color.js";
import { DEFAULT_WEBOS_CONFIG } from "./defaults.js";
import {
  DEFAULT_WALLPAPERS,
  WALLPAPER_FITS,
  type ModKey,
  type ParsedConf,
  type Theme,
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
    },
    binds: parsed.binds,
    execs: parsed.execs,
  };
}
