import { parseConf } from "./parser.js";
import { setConfigValue } from "./writer.js";

/**
 * Flat "section:key" paths that make up a portable "theme" — the visual look (chrome
 * dark/light, accent, border colors, decoration/blur, corner rounding, animation feel, UI font).
 * Deliberately excludes: `general:layout`/gaps (workspace-density preference, not "look"),
 * keybinds/exec, `misc:wallpaper_image`/`slideshow_dir` (paths inside the FS jail — meaningless
 * on a machine that doesn't have that file), and `misc:hostname`. See docs/decisions.md.
 */
export const THEME_FILE_KEYS: readonly string[] = [
  "general:theme",
  "general:col.active_border",
  "general:col.inactive_border",
  "general:rounding",
  "general:border_size",
  "decoration:window_bg",
  "decoration:active_opacity",
  "decoration:inactive_opacity",
  "decoration:blur:enabled",
  "decoration:blur:size",
  "animations:enabled",
  "animations:speed",
  "misc:accent",
  "misc:wallpaper",
  "misc:ui_font",
];

export const THEME_FILE_VERSION = 1;

export interface ThemeFile {
  webosTheme: typeof THEME_FILE_VERSION;
  name?: string;
  fields: Record<string, string>;
}

/** Picks the current values of `THEME_FILE_KEYS` out of a webos.conf text into a portable,
 * self-contained bundle (raw resolved values, not `$var` references — a theme file must stand
 * on its own without the exporting machine's variable definitions). */
export function exportThemeFile(confText: string, name?: string): ThemeFile {
  const flat = parseConf(confText).flat;
  const fields: Record<string, string> = {};
  for (const key of THEME_FILE_KEYS) {
    const value = flat[key];
    if (value !== undefined) fields[key] = value;
  }
  return name === undefined
    ? { webosTheme: THEME_FILE_VERSION, fields }
    : { webosTheme: THEME_FILE_VERSION, name, fields };
}

/**
 * Parses and validates a previously-exported theme file. Returns `null` (never throws) for
 * anything that isn't recognizably a webOS Tide theme file, so callers can show one clean error
 * message instead of a JSON parse stack trace. Unknown field keys are silently dropped — the
 * `fields` map is about to be fed straight into `setConfigValue` by `applyThemeFile`, so only
 * ever letting through paths from `THEME_FILE_KEYS` is what keeps a hand-edited or malicious
 * file from writing arbitrary config sections.
 */
export function parseThemeFile(json: string): ThemeFile | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  if (obj["webosTheme"] !== THEME_FILE_VERSION) return null;
  if (typeof obj["fields"] !== "object" || obj["fields"] === null) return null;

  const known = new Set(THEME_FILE_KEYS);
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj["fields"] as Record<string, unknown>)) {
    if (known.has(key) && typeof value === "string") fields[key] = value;
  }

  const name = typeof obj["name"] === "string" ? obj["name"] : undefined;
  return name === undefined
    ? { webosTheme: THEME_FILE_VERSION, fields }
    : { webosTheme: THEME_FILE_VERSION, name, fields };
}

/** Applies every field in a theme file onto an existing webos.conf text in one pass, chaining
 * `setConfigValue` calls onto one text buffer instead of one PUT per field — folding multiple
 * edits into a single write is what avoids the lost-update race described for `applyAccent` in
 * `QuickSettings.tsx`/docs/decisions.md. */
export function applyThemeFile(confText: string, theme: ThemeFile): string {
  let text = confText;
  for (const [key, value] of Object.entries(theme.fields)) {
    text = setConfigValue(text, key, value);
  }
  return text;
}
