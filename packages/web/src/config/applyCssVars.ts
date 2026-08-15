import type { UiFont, WebosConfig } from "@webos-tide/shared";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** `--mono`/`--disp` stay fixed (see UiFont in shared/config/types.ts) — only `--body`, the
 * general-purpose interface font, is user-selectable. All three families are already loaded via
 * index.html's Google Fonts link, so switching is instant. */
const UI_FONT_STACKS: Record<UiFont, string> = {
  grotesk: `"Space Grotesk", sans-serif`,
  unbounded: `"Unbounded", sans-serif`,
  mono: `"JetBrains Mono", ui-monospace, monospace`,
};

/** Maps a resolved WebosConfig onto the CSS custom properties the desktop's stylesheet reads
 * (see App.css) — geometry, colors, blur, opacity and animation duration, applied live. */
export function applyCssVars(
  config: WebosConfig,
  target: HTMLElement = document.documentElement,
): void {
  const [r, g, b] = config.misc.accentRgb;
  const style = target.style;

  style.setProperty("--acc", `rgb(${r}, ${g}, ${b})`);
  style.setProperty("--accA", `rgba(${r}, ${g}, ${b}, .22)`);
  style.setProperty("--r", `${config.general.rounding}px`);
  style.setProperty("--bs", `${config.general.borderSize}px`);
  style.setProperty("--blurpx", `${config.decoration.blurSize}px`);
  style.setProperty("--inop", String(config.decoration.inactiveOpacity));
  style.setProperty("--activeop", String(config.decoration.activeOpacity));

  const animMs = config.animations.enabled ? clamp(520 - config.animations.speed * 34, 90, 520) : 0;
  style.setProperty("--anim", `${animMs}ms`);

  style.setProperty("--grad", config.general.activeBorder);
  style.setProperty("--colin", config.general.inactiveBorder);
  style.setProperty("--winbg", config.decoration.windowBg);
  style.setProperty("--body", UI_FONT_STACKS[config.misc.uiFont]);

  target.classList.toggle("noblur", !config.decoration.blurEnabled);
  target.setAttribute("data-theme", config.general.theme);
}
