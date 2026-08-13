// @vitest-environment jsdom
import { DEFAULT_WEBOS_CONFIG, type WebosConfig } from "@webos-tide/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWmStore, type WmStore } from "./store";

function makeConfig(overrides: Partial<WebosConfig["general"]> = {}): WebosConfig {
  return {
    ...DEFAULT_WEBOS_CONFIG,
    general: { ...DEFAULT_WEBOS_CONFIG.general, gapsIn: 0, gapsOut: 0, ...overrides },
  };
}

let config: WebosConfig;
let wm: WmStore;

beforeEach(() => {
  config = makeConfig();
  wm = createWmStore(() => config);
  Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("spawn", () => {
  it("creates a window on the active workspace, tiled and focused", () => {
    const win = wm.spawn("terminal");
    expect(wm.getSnapshot().focusedId).toBe(win.id);
    expect(win.ws).toBe(0);
    expect(win.floating).toBe(false);
    expect(win.rect).not.toBeNull();
  });

  it("tiles a second window side by side with the first, splitting the available rect", () => {
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    const snap = wm.getSnapshot();
    const ra = snap.windows[a.id]?.rect;
    const rb = snap.windows[b.id]?.rect;
    expect(ra).toBeTruthy();
    expect(rb).toBeTruthy();
    // side-by-side split: combined width should cover the full 1000px available width
    expect((ra!.w as number) + (rb!.w as number)).toBeCloseTo(1000, 5);
    expect(ra!.h).toBe(800 - 36);
  });

  it("assigns increasing z on each spawn", () => {
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    const snap = wm.getSnapshot();
    expect(snap.windows[b.id]!.z).toBeGreaterThan(snap.windows[a.id]!.z);
  });
});

describe("kill", () => {
  it("marks dying immediately, then actually removes after the CSS anim duration", () => {
    vi.useFakeTimers();
    const a = wm.spawn("terminal");
    wm.kill(a.id);
    expect(wm.getSnapshot().windows[a.id]?.dying).toBe(true);
    expect(wm.getSnapshot().windows[a.id]).toBeDefined();

    vi.advanceTimersByTime(300);
    expect(wm.getSnapshot().windows[a.id]).toBeUndefined();
  });

  it("clears focus immediately and refocuses the remaining window once removal completes", () => {
    vi.useFakeTimers();
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    expect(wm.getSnapshot().focusedId).toBe(b.id);

    wm.kill(b.id);
    expect(wm.getSnapshot().focusedId).toBeNull();

    vi.advanceTimersByTime(300);
    expect(wm.getSnapshot().focusedId).toBe(a.id);
  });

  it("is a no-op if called twice on the same dying window", () => {
    vi.useFakeTimers();
    const a = wm.spawn("terminal");
    wm.kill(a.id);
    expect(() => wm.kill(a.id)).not.toThrow();
    vi.advanceTimersByTime(300);
    expect(wm.getSnapshot().windows[a.id]).toBeUndefined();
  });

  it("re-tiles the remaining windows after removal", () => {
    vi.useFakeTimers();
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    wm.kill(b.id);
    vi.advanceTimersByTime(300);
    // "a" should now take the full width again
    expect(wm.getSnapshot().windows[a.id]!.rect!.w).toBeCloseTo(1000, 5);
  });
});

describe("toggleFloat", () => {
  it("removes a window from tiling and back on toggle", () => {
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    wm.toggleFloat(b.id);

    const afterFloat = wm.getSnapshot();
    expect(afterFloat.windows[b.id]!.floating).toBe(true);
    // "a" alone should now cover the full width (b left the tiling)
    expect(afterFloat.windows[a.id]!.rect!.w).toBeCloseTo(1000, 5);

    wm.toggleFloat(b.id);
    const afterRetile = wm.getSnapshot();
    expect(afterRetile.windows[b.id]!.floating).toBe(false);
    expect(afterRetile.windows[a.id]!.rect!.w).toBeLessThan(1000);
  });

  it("floating window shows at its frect", () => {
    const a = wm.spawn("terminal");
    wm.toggleFloat(a.id);
    const snap = wm.getSnapshot();
    expect(snap.windows[a.id]!.rect).toEqual(snap.windows[a.id]!.frect);
  });
});

describe("toggleFullscreen", () => {
  it("covers the full viewport below the bar", () => {
    const a = wm.spawn("terminal");
    wm.toggleFullscreen(a.id);
    const rect = wm.getSnapshot().windows[a.id]!.rect!;
    expect(rect).toEqual({ x: 0, y: 0, w: 1000, h: 800 - 36 });
  });

  it("restores tiled geometry when toggled back off", () => {
    const a = wm.spawn("terminal");
    wm.spawn("terminal");
    const before = wm.getSnapshot().windows[a.id]!.rect;
    wm.toggleFullscreen(a.id);
    wm.toggleFullscreen(a.id);
    expect(wm.getSnapshot().windows[a.id]!.rect).toEqual(before);
  });
});

describe("workspaces", () => {
  it("switchWorkspace changes activeWs and focuses the last window there", () => {
    wm.spawn("terminal");
    wm.switchWorkspace(1);
    expect(wm.getSnapshot().activeWs).toBe(1);
    expect(wm.getSnapshot().focusedId).toBeNull();

    wm.switchWorkspace(0);
    expect(wm.getSnapshot().focusedId).not.toBeNull();
  });

  it("moveToWorkspace re-tiles both the old and new workspace", () => {
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    wm.moveToWorkspace(b.id, 5);

    expect(wm.getSnapshot().windows[b.id]!.ws).toBe(5);
    expect(wm.getSnapshot().windows[a.id]!.rect!.w).toBeCloseTo(1000, 5); // alone again on ws 0

    wm.switchWorkspace(5);
    expect(wm.getSnapshot().windows[b.id]!.rect!.w).toBeCloseTo(1000, 5); // alone on ws 5
  });

  it("moveToWorkspace refocuses a remaining window on the old workspace if the moved one was focused", () => {
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    expect(wm.getSnapshot().focusedId).toBe(b.id);
    wm.moveToWorkspace(b.id, 3);
    expect(wm.getSnapshot().focusedId).toBe(a.id);
  });
});

describe("cycleFocus", () => {
  it("cycles through windows on the active workspace and wraps around", () => {
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    const c = wm.spawn("terminal");
    expect(wm.getSnapshot().focusedId).toBe(c.id);
    wm.cycleFocus();
    expect(wm.getSnapshot().focusedId).toBe(a.id);
    wm.cycleFocus();
    expect(wm.getSnapshot().focusedId).toBe(b.id);
  });
});

describe("focusDir / swapDir", () => {
  it("focusDir moves focus spatially without changing tiling", () => {
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    expect(wm.getSnapshot().focusedId).toBe(b.id);
    wm.focusDir("l");
    expect(wm.getSnapshot().focusedId).toBe(a.id);
  });

  it("swapDir under dwindle exchanges which window sits in which tiled slot", () => {
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    const rectABefore = wm.getSnapshot().windows[a.id]!.rect;
    const rectBBefore = wm.getSnapshot().windows[b.id]!.rect;

    wm.swapDir("l"); // b is focused; swap with a to its left
    const snap = wm.getSnapshot();
    expect(snap.windows[a.id]!.rect).toEqual(rectBBefore);
    expect(snap.windows[b.id]!.rect).toEqual(rectABefore);
  });

  it("swapDir under master exchanges positions in the master order", () => {
    config = makeConfig({ layout: "master" });
    const a = wm.spawn("terminal");
    const b = wm.spawn("terminal");
    const rectABefore = wm.getSnapshot().windows[a.id]!.rect;
    wm.swapDir("l");
    expect(wm.getSnapshot().windows[b.id]!.rect).toEqual(rectABefore);
  });
});

describe("resizeDir", () => {
  it("adjusts the dwindle split ratio, moving the shared border in the given direction", () => {
    const a = wm.spawn("terminal");
    wm.spawn("terminal");
    const widthBefore = wm.getSnapshot().windows[a.id]!.rect!.w;
    // ratio always governs the split's node.a share ("a", the host/left pane) regardless of
    // which side is currently focused — "r" moves the shared border right, growing "a".
    wm.resizeDir("r");
    const widthAfter = wm.getSnapshot().windows[a.id]!.rect!.w;
    expect(widthAfter).toBeGreaterThan(widthBefore);

    wm.resizeDir("l");
    wm.resizeDir("l");
    expect(wm.getSnapshot().windows[a.id]!.rect!.w).toBeLessThan(widthBefore);
  });

  it("adjusts masterRatio under master layout", () => {
    config = makeConfig({ layout: "master" });
    const a = wm.spawn("terminal");
    wm.spawn("terminal");
    const widthBefore = wm.getSnapshot().windows[a.id]!.rect!.w;
    wm.resizeDir("r");
    expect(wm.getSnapshot().windows[a.id]!.rect!.w).toBeGreaterThan(widthBefore);
  });

  it("resizes a floating window's frect directly, respecting the minimum size", () => {
    const a = wm.spawn("terminal");
    wm.toggleFloat(a.id);
    const before = wm.getSnapshot().windows[a.id]!.frect;
    wm.resizeDir("r");
    const after = wm.getSnapshot().windows[a.id]!.frect;
    expect(after.w).toBe(before.w + 40);
  });
});

describe("openApp", () => {
  it("spawns a fresh window every time for non-singleton apps", () => {
    const a = wm.openApp("terminal");
    const b = wm.openApp("terminal");
    expect(a.id).not.toBe(b.id);
  });

  it("reuses and focuses the existing window for singleton apps", () => {
    const first = wm.openApp("about");
    wm.spawn("terminal"); // steal focus
    const second = wm.openApp("about");
    expect(second.id).toBe(first.id);
    expect(wm.getSnapshot().focusedId).toBe(first.id);
    expect(Object.keys(wm.getSnapshot().windows)).toHaveLength(2); // about + terminal, no dupe
  });

  it("switches workspace to reach a singleton app opened from elsewhere", () => {
    const first = wm.openApp("about");
    wm.switchWorkspace(2);
    wm.openApp("about");
    expect(wm.getSnapshot().activeWs).toBe(first.ws);
  });
});
