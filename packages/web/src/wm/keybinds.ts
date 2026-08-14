import type { Bind, ModKey } from "@webos-tide/shared";

export interface ModState {
  s: boolean;
  c: boolean;
  a: boolean;
  h: boolean;
}

export interface KeyEventLike {
  code: string;
  key: string;
}

/**
 * Canonical key name for matching against `Bind.key`, which `packages/shared`'s parser always
 * stores uppercased. This must ALSO always uppercase, unlike the design-reference prototype's
 * `normKey` — there, multi-character keys (Enter/Tab/Space/Slash/arrows) fell through to a
 * mixed-case `return k`, permanently mismatching parseBind's uppercased `Bind.key` and silently
 * breaking every non-single-character default bind (launcher, arrows, Tab-cycle, etc). See
 * docs/decisions.md.
 */
export function normKey(e: KeyEventLike): string {
  const code = e.code || "";
  if (code.startsWith("Key")) return code.slice(3).toUpperCase();
  if (code.startsWith("Digit")) return code.slice(5);
  let k = e.key;
  if (k === " ") return "SPACE";
  if (k.startsWith("Arrow")) k = k.slice(5);
  if (k === "/") return "SLASH";
  return k.toUpperCase();
}

/**
 * Real Super rarely reaches the page outside a captured window: the OS (or the browser itself,
 * pre-fullscreen) reserves it as a system shortcut, so `SUPER`-bound actions would otherwise go
 * dead in an ordinary browser tab (see docs/decisions.md). Under `modKey: "ctrl+alt"` (the
 * default), physical Ctrl+Alt is read as logical SUPER whenever `document.fullscreenElement` is
 * unset — and reverts to honoring the real Super key the moment Keyboard Lock is actually
 * granted (fullscreen), since at that point Super genuinely does reach the page and the
 * substitution would only get in the way. `modKey: "super"` disables the substitution outright;
 * `modKey: "leader"` also leaves this function alone — its Ctrl+Space prefix sequence is a
 * different interaction shape entirely, handled in keybindEngine.ts, not a per-event mod remap.
 */
export function modsFromEvent(
  e: { metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean },
  modKey: ModKey = "super",
): ModState {
  if (modKey === "ctrl+alt" && !document.fullscreenElement && e.ctrlKey && e.altKey) {
    return { s: true, c: false, a: false, h: e.shiftKey };
  }
  return { s: e.metaKey, c: e.ctrlKey, a: e.altKey, h: e.shiftKey };
}

export function matchBind(binds: readonly Bind[], key: string, mods: ModState): Bind | null {
  return (
    binds.find(
      (b) => b.s === mods.s && b.c === mods.c && b.a === mods.a && b.h === mods.h && b.key === key,
    ) ?? null
  );
}
