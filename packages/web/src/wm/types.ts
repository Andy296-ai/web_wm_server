export type AppId =
  | "terminal"
  | "files"
  | "conf"
  | "notes"
  | "about"
  | "settings"
  | "monitor"
  | "docker"
  | "git"
  | "logs"
  | "editor"
  | "pdf"
  | "media"
  | "photo";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Direction = "l" | "r" | "u" | "d";

export interface WmWindow {
  id: string;
  appId: AppId;
  /** Extra bit appended to the bar title, e.g. an open filename. */
  docTitle: string | null;
  ws: number;
  floating: boolean;
  fullscreen: boolean;
  /** Last rect this window was actually placed at (tiled, floating, or fullscreen). Null until
   * laid out once. */
  rect: Rect | null;
  /** Floating geometry — kept even while tiled, so toggling float back on restores it. */
  frect: Rect;
  z: number;
  /** Playing the close animation — still rendered (for the fade-out), already gone from the
   * tiling tree/master order. */
  dying: boolean;
}

export interface AppDef {
  id: AppId;
  title: string;
  /** Default floating size [w, h]. */
  size: [number, number];
  /** Space-separated search keywords for the launcher. */
  keywords: string;
  /** At most one instance — reuse/focus the existing window instead of spawning another. */
  singleton: boolean;
}
