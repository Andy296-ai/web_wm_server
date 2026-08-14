import type { Bind } from "@webos-tide/shared";
import { notify } from "../components/notifications";
import { configStore } from "../config/configStore";
import { nextWallpaper } from "../lib/wallpaperActions";
import type { AppId } from "./types";
import { matchBind, modsFromEvent, normKey } from "./keybinds";
import { wmStore } from "./store";
import type { Direction } from "./types";

interface NavigatorWithKeyboard extends Navigator {
  keyboard?: { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void };
}

export interface KeybindCallbacks {
  toggleLauncher: () => void;
  closeAllOverlays: () => void;
  hasOpenOverlay: () => boolean;
  onExit: () => void;
}

function wsIdx(arg: string): number {
  if (arg === "0") return 9;
  const n = parseInt(arg, 10);
  return Math.max(0, Math.min(9, (Number.isNaN(n) ? 1 : n) - 1));
}

function hasFullscreenWindow(): boolean {
  return Object.values(wmStore.getSnapshot().windows).some((w) => w.fullscreen);
}

async function enterCapture(): Promise<void> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    await (navigator as NavigatorWithKeyboard).keyboard?.lock?.();
  } catch {
    // Fullscreen/Keyboard Lock require a user gesture and aren't available everywhere —
    // the window still becomes fullscreen inside the page either way.
  }
}

function unfullscreenAllWindows(): void {
  for (const w of Object.values(wmStore.getSnapshot().windows)) {
    if (w.fullscreen) wmStore.toggleFullscreen(w.id);
  }
  try {
    (navigator as NavigatorWithKeyboard).keyboard?.unlock?.();
  } catch {
    // ignore
  }
}

async function releaseCapture(): Promise<void> {
  unfullscreenAllWindows();
  if (document.fullscreenElement) {
    try {
      await document.exitFullscreen();
    } catch {
      // ignore
    }
  }
}

/**
 * Without a granted Keyboard Lock (unsupported browser, or the lock request silently failing —
 * both real possibilities, see enterCapture's catch), Esc isn't interceptable in real fullscreen
 * and the browser exits it natively on its own, bypassing releaseCapture entirely. Left alone,
 * the WM model would still think the window is fullscreen while the page is windowed again.
 * This resyncs on any exit path (native Esc, browser chrome, OS gesture) — a no-op when the exit
 * already went through releaseCapture, since by then no window is marked fullscreen anymore.
 */
function onFullscreenChange(): void {
  if (!document.fullscreenElement) unfullscreenAllWindows();
}

function runBind(bind: Bind, callbacks: KeybindCallbacks): void {
  const focusedId = wmStore.getSnapshot().focusedId;
  switch (bind.action) {
    case "exec":
      wmStore.openApp(bind.arg as AppId);
      break;
    case "launcher":
      callbacks.toggleLauncher();
      break;
    case "killactive":
      if (focusedId) wmStore.kill(focusedId);
      break;
    case "togglefloating":
      if (focusedId) wmStore.toggleFloat(focusedId);
      break;
    case "fullscreen":
      if (focusedId) wmStore.toggleFullscreen(focusedId);
      break;
    case "workspace":
      wmStore.switchWorkspace(wsIdx(bind.arg));
      break;
    case "movetoworkspace":
      if (focusedId) wmStore.moveToWorkspace(focusedId, wsIdx(bind.arg));
      break;
    case "focus":
      wmStore.focusDir(bind.arg as Direction);
      break;
    case "swap":
      wmStore.swapDir(bind.arg as Direction);
      break;
    case "resize":
      wmStore.resizeDir(bind.arg as Direction);
      break;
    case "cyclefocus":
      wmStore.cycleFocus();
      break;
    case "wallpaper":
      nextWallpaper();
      break;
    case "reload":
      void configStore.fetchConfig().then(() => notify("Конфигурация", "webos.conf перезагружен"));
      break;
    case "exit":
      callbacks.onExit();
      break;
  }
}

/** How long an armed leader prefix (`modKey: "leader"`, Ctrl+Space) waits for its follow-up key
 * before giving up — long enough to not feel hair-trigger, short enough that a stray Ctrl+Space
 * doesn't leave the engine silently waiting for a keypress that never comes. */
const LEADER_TIMEOUT_MS = 2000;

/**
 * Single global keydown listener: reads binds/focus fresh from the stores on every keystroke
 * (not via closures) so a config reload never leaves stale binds active. Esc's meaning per
 * SPEC ("тумблер режима захвата клавиатуры... вне захвата не перехватывается") is read here as
 * tied to fullscreen: SUPER+M enters fullscreen + requests navigator.keyboard.lock() (below),
 * and Esc is what releases that capture; with nothing captured and no overlay open, Esc is left
 * untouched for the browser. See docs/decisions.md.
 */
export function installKeybindEngine(callbacks: KeybindCallbacks): () => void {
  let leaderPending = false;
  let leaderTimer: ReturnType<typeof setTimeout> | null = null;

  function clearLeader(): void {
    leaderPending = false;
    if (leaderTimer !== null) {
      clearTimeout(leaderTimer);
      leaderTimer = null;
    }
  }

  function onKeyDown(e: KeyboardEvent): void {
    const modKey = configStore.getSnapshot().config.general.modKey;
    const key = normKey(e);

    // modKey: "leader" — Ctrl+Space arms a one-shot prefix; the very next keypress is looked up
    // as if SUPER were held, instead of any chord remapping. Doesn't touch modsFromEvent at all
    // (see its doc comment) — this is a fully separate two-step interaction, handled here where
    // the pending-state machine already lives alongside fullscreen capture tracking.
    if (modKey === "leader") {
      if (leaderPending) {
        e.preventDefault();
        e.stopPropagation();
        clearLeader();
        if (key === "ESCAPE") return; // cancel only — no bind lookup, no other Esc behavior
        const binds = configStore.getSnapshot().config.binds;
        const bind = matchBind(binds, key, { s: true, c: false, a: false, h: e.shiftKey });
        if (bind) runBind(bind, callbacks);
        return;
      }
      if (e.ctrlKey && !e.altKey && !e.metaKey && key === "SPACE") {
        e.preventDefault();
        e.stopPropagation();
        leaderPending = true;
        notify("Клавиатура", "Leader: следующая клавиша — как SUPER+…");
        leaderTimer = setTimeout(clearLeader, LEADER_TIMEOUT_MS);
        return;
      }
    }

    const mods = modsFromEvent(e, modKey);
    const binds = configStore.getSnapshot().config.binds;
    const bind = matchBind(binds, key, mods);
    if (bind) {
      e.preventDefault();
      e.stopPropagation();
      runBind(bind, callbacks);
      return;
    }
    if (key === "ESCAPE") {
      if (hasFullscreenWindow()) {
        e.preventDefault();
        void releaseCapture();
      } else if (callbacks.hasOpenOverlay()) {
        callbacks.closeAllOverlays();
      }
    }
  }

  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("fullscreenchange", onFullscreenChange);

  let wasFullscreen = hasFullscreenWindow();
  const unsubscribeWm = wmStore.subscribe(() => {
    const isFullscreen = hasFullscreenWindow();
    if (isFullscreen && !wasFullscreen) void enterCapture();
    else if (!isFullscreen && wasFullscreen) void releaseCapture();
    wasFullscreen = isFullscreen;
  });

  return () => {
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("fullscreenchange", onFullscreenChange);
    unsubscribeWm();
    clearLeader();
  };
}
