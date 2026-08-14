import { editorStore } from "../apps/editorStore";
import { isAppId } from "../apps/registry";
import { getWindowParams, setWindowParams } from "../apps/windowParams";
import { WORKSPACE_COUNT, wmStore, type WmStore } from "./store";
import type { AppId, Rect } from "./types";

/** `sessionStorage`, not `localStorage` — "reopen windows after tab reload" is a same-tab-
 * session concept; a real desktop dock/taskbar doesn't resurrect yesterday's windows every time
 * you log in, and neither should this survive an actual tab close. */
const STORAGE_KEY = "webos-tide:session:v1";
const SAVE_DEBOUNCE_MS = 400;

interface SavedWindow {
  appId: string;
  ws: number;
  floating: boolean;
  frect: Rect;
  filePath?: string;
  cwd?: string;
}

interface SavedSession {
  windows: SavedWindow[];
  activeWs: number;
  /** The "editor" app is a singleton with its own multi-tab store (`editorStore`), independent of
   * any window's `windowParams` — Files.tsx opens files there directly, not via `setWindowParams`.
   * So an editor window's open files live here, at the session level, rather than per-window. */
  editorTabs?: string[];
  editorActivePath?: string;
}

function isRect(v: unknown): v is Rect {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r["x"] === "number" &&
    typeof r["y"] === "number" &&
    typeof r["w"] === "number" &&
    typeof r["h"] === "number"
  );
}

function isSavedSession(v: unknown): v is SavedSession {
  if (!v || typeof v !== "object") return false;
  const obj = v as Record<string, unknown>;
  if (typeof obj["activeWs"] !== "number" || !Array.isArray(obj["windows"])) return false;
  if (obj["editorTabs"] !== undefined) {
    if (
      !Array.isArray(obj["editorTabs"]) ||
      !obj["editorTabs"].every((p) => typeof p === "string")
    ) {
      return false;
    }
  }
  if (obj["editorActivePath"] !== undefined && typeof obj["editorActivePath"] !== "string") {
    return false;
  }
  return obj["windows"].every((w: unknown) => {
    if (!w || typeof w !== "object") return false;
    const win = w as Record<string, unknown>;
    return (
      typeof win["appId"] === "string" &&
      typeof win["ws"] === "number" &&
      typeof win["floating"] === "boolean" &&
      isRect(win["frect"])
    );
  });
}

function saveSession(wm: WmStore): void {
  const state = wm.getSnapshot();
  const windows: SavedWindow[] = Object.values(state.windows)
    .filter((w) => !w.dying)
    .map((w) => {
      const params = getWindowParams(w.id);
      const saved: SavedWindow = { appId: w.appId, ws: w.ws, floating: w.floating, frect: w.frect };
      if (params?.filePath !== undefined) saved.filePath = params.filePath;
      if (params?.cwd !== undefined) saved.cwd = params.cwd;
      return saved;
    });
  const session: SavedSession = { windows, activeWs: state.activeWs };
  const editorState = editorStore.getSnapshot();
  if (editorState.tabs.length > 0) {
    session.editorTabs = editorState.tabs.map((t) => t.path);
    const activeTab = editorState.tabs.find((t) => t.id === editorState.activeId);
    if (activeTab) session.editorActivePath = activeTab.path;
  }
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // sessionStorage unavailable (private-mode quirk, quota) — restore just won't have anything
    // to work with next time; not worth surfacing to the user for a convenience feature.
  }
}

/** Subscribes to every WM change and keeps a debounced snapshot in `sessionStorage` — call once
 * at boot. Returns an uninstall function (mirrors `installKeybindEngine`'s shape). `wm` defaults
 * to the real singleton; tests pass an isolated `createWmStore(...)` instance instead, the same
 * way `wm/store.test.ts` itself does. */
export function installSessionPersistence(wm: WmStore = wmStore): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsubscribe = wm.subscribe(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      saveSession(wm);
    }, SAVE_DEBOUNCE_MS);
  });
  return () => {
    if (timer) clearTimeout(timer);
    unsubscribe();
  };
}

/**
 * Recreates every saved window (right app, workspace, floating geometry, and — via
 * `windowParams` — the file/cwd it was pointed at) and switches to the saved active workspace.
 * Returns whether anything was actually restored, so the caller knows whether to fall back to
 * the normal `exec-once` boot sequence. Terminal windows come back as a FRESH shell at the saved
 * `cwd` rather than with their exact scrollback — the PTY session itself lives server-side keyed
 * by a per-mount id that a page reload can't recover, a known, honest limitation rather than an
 * attempt to fake continuity. See docs/decisions.md.
 */
export function restoreSession(wm: WmStore = wmStore): boolean {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
  if (!raw) return false;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!isSavedSession(parsed)) return false;

  const validWindows = parsed.windows.filter((w): w is SavedWindow & { appId: AppId } =>
    isAppId(w.appId),
  );
  if (validWindows.length === 0) return false;

  for (const saved of validWindows) {
    const win = wm.spawn(saved.appId);
    if (saved.filePath !== undefined || saved.cwd !== undefined) {
      const params: { filePath?: string; cwd?: string } = {};
      if (saved.filePath !== undefined) params.filePath = saved.filePath;
      if (saved.cwd !== undefined) params.cwd = saved.cwd;
      setWindowParams(win.id, params);
    }
    if (saved.ws !== win.ws && saved.ws >= 0 && saved.ws < WORKSPACE_COUNT) {
      wm.moveToWorkspace(win.id, saved.ws);
    }
    if (saved.floating) {
      wm.toggleFloat(win.id);
      wm.setFloatRect(win.id, saved.frect);
    }
  }
  if (parsed.activeWs >= 0 && parsed.activeWs < WORKSPACE_COUNT) {
    wm.switchWorkspace(parsed.activeWs);
  }
  if (parsed.editorTabs && parsed.editorTabs.length > 0) {
    const paths = parsed.editorTabs;
    const activePath = parsed.editorActivePath;
    void Promise.all(paths.map((p) => editorStore.openFile(p))).then(() => {
      if (activePath === undefined) return;
      const tab = editorStore.getSnapshot().tabs.find((t) => t.path === activePath);
      if (tab) editorStore.setActive(tab.id);
    });
  }
  return true;
}
