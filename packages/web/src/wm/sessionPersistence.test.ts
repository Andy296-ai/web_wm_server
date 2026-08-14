// @vitest-environment jsdom
import { DEFAULT_WEBOS_CONFIG, type WebosConfig } from "@webos-tide/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editorStore } from "../apps/editorStore";
import { getWindowParams, setWindowParams } from "../apps/windowParams";
import { installSessionPersistence, restoreSession } from "./sessionPersistence";
import { createWmStore, type WmStore } from "./store";

function makeConfig(): WebosConfig {
  return {
    ...DEFAULT_WEBOS_CONFIG,
    general: { ...DEFAULT_WEBOS_CONFIG.general, gapsIn: 0, gapsOut: 0 },
  };
}

function freshStore(): WmStore {
  return createWmStore(() => makeConfig());
}

const SAVE_DEBOUNCE_MS = 400;

beforeEach(() => {
  Object.defineProperty(window, "innerWidth", { value: 1200, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  sessionStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("installSessionPersistence + restoreSession", () => {
  it("saves a debounced snapshot after WM changes, restored into a fresh store afterwards", () => {
    const savingWm = freshStore();
    const uninstall = installSessionPersistence(savingWm);

    savingWm.spawn("terminal");
    savingWm.spawn("files");
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS);
    uninstall();

    const restoringWm = freshStore();
    const restored = restoreSession(restoringWm);
    expect(restored).toBe(true);

    const appIds = Object.values(restoringWm.getSnapshot().windows)
      .map((w) => w.appId)
      .sort();
    expect(appIds).toEqual(["files", "terminal"]);
  });

  it("restores floating geometry and the filePath windowParams a saved window had", () => {
    const savingWm = freshStore();
    const uninstall = installSessionPersistence(savingWm);

    const win = savingWm.spawn("editor");
    setWindowParams(win.id, { filePath: "notes/todo.md" });
    savingWm.toggleFloat(win.id);
    savingWm.setFloatRect(win.id, { x: 111, y: 22, w: 333, h: 244 });
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS);
    uninstall();

    const restoringWm = freshStore();
    restoreSession(restoringWm);

    const restoredWindows = Object.values(restoringWm.getSnapshot().windows);
    expect(restoredWindows).toHaveLength(1);
    const restored = restoredWindows[0]!;
    expect(restored.appId).toBe("editor");
    expect(restored.floating).toBe(true);
    expect(restored.frect).toEqual({ x: 111, y: 22, w: 333, h: 244 });
    expect(getWindowParams(restored.id)?.filePath).toBe("notes/todo.md");
  });

  it("restores the workspace each window was on, and the active workspace", () => {
    const savingWm = freshStore();
    const uninstall = installSessionPersistence(savingWm);

    const winA = savingWm.spawn("terminal");
    savingWm.moveToWorkspace(winA.id, 3);
    savingWm.switchWorkspace(3);
    const winB = savingWm.spawn("files"); // spawned while ws 3 is active
    void winB;
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS);
    uninstall();

    const restoringWm = freshStore();
    restoreSession(restoringWm);

    const snapshot = restoringWm.getSnapshot();
    expect(snapshot.activeWs).toBe(3);
    expect(Object.values(snapshot.windows).every((w) => w.ws === 3)).toBe(true);
  });

  it("returns false and leaves the store empty when nothing was ever saved", () => {
    const wm = freshStore();
    expect(restoreSession(wm)).toBe(false);
    expect(Object.keys(wm.getSnapshot().windows)).toHaveLength(0);
  });

  it("returns false for corrupted sessionStorage content instead of throwing", () => {
    sessionStorage.setItem("webos-tide:session:v1", "{not valid json");
    const wm = freshStore();
    expect(() => restoreSession(wm)).not.toThrow();
    expect(restoreSession(wm)).toBe(false);
  });

  it("returns false for well-formed JSON that doesn't match the expected shape", () => {
    sessionStorage.setItem("webos-tide:session:v1", JSON.stringify({ hello: "world" }));
    const wm = freshStore();
    expect(restoreSession(wm)).toBe(false);
  });

  it("skips a saved window whose appId no longer exists, without crashing", () => {
    sessionStorage.setItem(
      "webos-tide:session:v1",
      JSON.stringify({
        activeWs: 0,
        windows: [
          {
            appId: "this-app-was-removed",
            ws: 0,
            floating: false,
            frect: { x: 0, y: 0, w: 1, h: 1 },
          },
        ],
      }),
    );
    const wm = freshStore();
    expect(restoreSession(wm)).toBe(false);
    expect(Object.keys(wm.getSnapshot().windows)).toHaveLength(0);
  });

  it("captures editorStore's open tabs into the saved session", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: "hi" }) }),
    );
    for (const t of editorStore.getSnapshot().tabs) editorStore.closeTab(t.id);

    const savingWm = freshStore();
    const uninstall = installSessionPersistence(savingWm);
    savingWm.spawn("editor");
    void editorStore.openFile("a.md");
    void editorStore.openFile("b.md");
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS);
    uninstall();

    const raw = sessionStorage.getItem("webos-tide:session:v1");
    const parsed = JSON.parse(raw!) as { editorTabs?: string[]; editorActivePath?: string };
    expect(parsed.editorTabs).toEqual(["a.md", "b.md"]);
    expect(parsed.editorActivePath).toBe("b.md");

    for (const t of editorStore.getSnapshot().tabs) editorStore.closeTab(t.id);
    vi.unstubAllGlobals();
  });

  it("restoreSession reopens saved editor tabs and restores the active one", async () => {
    vi.useRealTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const path = decodeURIComponent(new URL(url, "http://x").searchParams.get("path") ?? "");
        return Promise.resolve({ ok: true, json: async () => ({ text: `content:${path}` }) });
      }),
    );
    for (const t of editorStore.getSnapshot().tabs) editorStore.closeTab(t.id);

    sessionStorage.setItem(
      "webos-tide:session:v1",
      JSON.stringify({
        activeWs: 0,
        windows: [{ appId: "editor", ws: 0, floating: false, frect: { x: 0, y: 0, w: 1, h: 1 } }],
        editorTabs: ["one.md", "two.md"],
        editorActivePath: "two.md",
      }),
    );

    const wm = freshStore();
    expect(restoreSession(wm)).toBe(true);

    await vi.waitFor(() => {
      expect(editorStore.getSnapshot().tabs.map((t) => t.path)).toEqual(["one.md", "two.md"]);
    });
    const snap = editorStore.getSnapshot();
    const active = snap.tabs.find((t) => t.id === snap.activeId);
    expect(active?.path).toBe("two.md");

    for (const t of editorStore.getSnapshot().tabs) editorStore.closeTab(t.id);
    vi.unstubAllGlobals();
  });

  it("uninstall() stops saving further changes", () => {
    const savingWm = freshStore();
    const uninstall = installSessionPersistence(savingWm);
    savingWm.spawn("terminal");
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS);
    uninstall();

    savingWm.spawn("files"); // after uninstall — must not be captured by a late debounced save
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS);

    const restoringWm = freshStore();
    restoreSession(restoringWm);
    const appIds = Object.values(restoringWm.getSnapshot().windows).map((w) => w.appId);
    expect(appIds).toEqual(["terminal"]);
  });
});
