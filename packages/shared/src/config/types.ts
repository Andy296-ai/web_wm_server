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

export interface GeneralConfig {
  layout: Layout;
  gapsIn: number;
  gapsOut: number;
  borderSize: number;
  rounding: number;
  /** CSS color or gradient (`linear-gradient(...)`) string, ready to use. */
  activeBorder: string;
  inactiveBorder: string;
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

export interface MiscConfig {
  wallpaper: Wallpaper;
  /** CSS color string. */
  accent: string;
  /** [r,g,b] for canvas-based wallpaper rendering. */
  accentRgb: [number, number, number];
  hostname: string;
}

export interface WebosConfig {
  general: GeneralConfig;
  decoration: DecorationConfig;
  animations: AnimationsConfig;
  misc: MiscConfig;
  binds: Bind[];
  execs: string[];
}
