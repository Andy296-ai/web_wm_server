// @vitest-environment jsdom
import { DEFAULT_CONF } from "@webos-tide/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configStore } from "../config/configStore";
import { installKeybindEngine, type KeybindCallbacks } from "./keybindEngine";
import { wmStore } from "./store";

function mockFetchOnce(body: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }),
  );
}

function press(opts: {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: opts.key,
    code: opts.code ?? opts.key,
    metaKey: !!opts.metaKey,
    ctrlKey: !!opts.ctrlKey,
    altKey: !!opts.altKey,
    shiftKey: !!opts.shiftKey,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(event);
  return event;
}

let cleanup: () => void;
let callbacks: KeybindCallbacks & {
  toggleLauncher: ReturnType<typeof vi.fn<() => void>>;
  closeAllOverlays: ReturnType<typeof vi.fn<() => void>>;
  hasOpenOverlay: ReturnType<typeof vi.fn<() => boolean>>;
  onExit: ReturnType<typeof vi.fn<() => void>>;
};

beforeEach(async () => {
  mockFetchOnce({ text: DEFAULT_CONF });
  await configStore.fetchConfig();
  if (wmStore.getSnapshot().activeWs !== 0) wmStore.switchWorkspace(0);

  callbacks = {
    toggleLauncher: vi.fn(() => {}),
    closeAllOverlays: vi.fn(() => {}),
    hasOpenOverlay: vi.fn(() => false),
    onExit: vi.fn(() => {}),
  };
  cleanup = installKeybindEngine(callbacks);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("installKeybindEngine", () => {
  it("SUPER+Q (default: exec terminal) spawns a new window", () => {
    const before = Object.keys(wmStore.getSnapshot().windows).length;
    press({ key: "q", code: "KeyQ", metaKey: true });
    expect(Object.keys(wmStore.getSnapshot().windows).length).toBe(before + 1);
  });

  it("SUPER+Space (default: launcher) invokes the toggleLauncher callback", () => {
    press({ key: " ", code: "Space", metaKey: true });
    expect(callbacks.toggleLauncher).toHaveBeenCalledTimes(1);
  });

  it("SUPER+C (default: killactive) kills the focused window", () => {
    vi.useFakeTimers();
    const w = wmStore.spawn("terminal");
    press({ key: "c", code: "KeyC", metaKey: true });
    expect(wmStore.getSnapshot().windows[w.id]?.dying).toBe(true);
  });

  it("SUPER+2 (default: workspace 2) switches the active workspace", () => {
    press({ key: "2", code: "Digit2", metaKey: true });
    expect(wmStore.getSnapshot().activeWs).toBe(1);
  });

  it("ALT+Tab (default: cyclefocus) moves focus among windows on the workspace", () => {
    // Isolate on an otherwise-untouched workspace — wmStore is a real singleton shared across
    // tests in this file, and other cases spawn windows onto workspace 0.
    wmStore.switchWorkspace(7);
    const a = wmStore.spawn("terminal");
    const b = wmStore.spawn("terminal");
    expect(wmStore.getSnapshot().focusedId).toBe(b.id);
    press({ key: "Tab", code: "Tab", altKey: true });
    expect(wmStore.getSnapshot().focusedId).toBe(a.id);
  });

  it("does nothing and does not throw for an unbound key combination", () => {
    const before = wmStore.getSnapshot();
    expect(() => press({ key: "z", code: "KeyZ" })).not.toThrow();
    expect(wmStore.getSnapshot()).toBe(before);
  });

  it("Escape closes an open overlay via the callback when nothing is fullscreen", () => {
    callbacks.hasOpenOverlay.mockReturnValue(true);
    press({ key: "Escape", code: "Escape" });
    expect(callbacks.closeAllOverlays).toHaveBeenCalledTimes(1);
  });

  it("Escape does nothing when no overlay is open and nothing is fullscreen", () => {
    press({ key: "Escape", code: "Escape" });
    expect(callbacks.closeAllOverlays).not.toHaveBeenCalled();
  });

  it("Ctrl+Alt+Q outside fullscreen triggers SUPER+Q's action, same as real Super (modKey: ctrl+alt default)", () => {
    expect(document.fullscreenElement).toBeFalsy();
    const before = Object.keys(wmStore.getSnapshot().windows).length;
    press({ key: "q", code: "KeyQ", ctrlKey: true, altKey: true });
    expect(Object.keys(wmStore.getSnapshot().windows).length).toBe(before + 1);
  });

  it("once fullscreen (Keyboard Lock granted), real Super works and Ctrl+Alt no longer substitutes", () => {
    const el = document.createElement("div");
    Object.defineProperty(document, "fullscreenElement", { value: el, configurable: true });
    try {
      const before = Object.keys(wmStore.getSnapshot().windows).length;
      press({ key: "q", code: "KeyQ", ctrlKey: true, altKey: true });
      expect(Object.keys(wmStore.getSnapshot().windows).length).toBe(before);

      press({ key: "q", code: "KeyQ", metaKey: true });
      expect(Object.keys(wmStore.getSnapshot().windows).length).toBe(before + 1);
    } finally {
      Object.defineProperty(document, "fullscreenElement", {
        value: undefined,
        configurable: true,
      });
    }
  });

  describe("modKey: leader", () => {
    async function loadLeaderConfig(): Promise<void> {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }),
      );
      const result = await configStore.applyText(`
general {
    mod_key = leader
}
bind = SUPER, Q, exec, terminal
`);
      expect(result.ok).toBe(true);
    }

    it("Ctrl+Space arms the prefix; the next key acts as if SUPER were held", async () => {
      await loadLeaderConfig();
      const before = Object.keys(wmStore.getSnapshot().windows).length;

      press({ key: " ", code: "Space", ctrlKey: true });
      press({ key: "q", code: "KeyQ" });

      expect(Object.keys(wmStore.getSnapshot().windows).length).toBe(before + 1);
    });

    it("Escape cancels an armed prefix instead of running anything", async () => {
      await loadLeaderConfig();
      const before = Object.keys(wmStore.getSnapshot().windows).length;

      press({ key: " ", code: "Space", ctrlKey: true });
      press({ key: "Escape", code: "Escape" });
      press({ key: "q", code: "KeyQ" }); // plain Q, unarmed by now — must NOT spawn either

      expect(Object.keys(wmStore.getSnapshot().windows).length).toBe(before);
    });

    it("an armed prefix expires on its own after the timeout", async () => {
      vi.useFakeTimers();
      await loadLeaderConfig();
      const before = Object.keys(wmStore.getSnapshot().windows).length;

      press({ key: " ", code: "Space", ctrlKey: true });
      vi.advanceTimersByTime(5000);
      press({ key: "q", code: "KeyQ" });

      expect(Object.keys(wmStore.getSnapshot().windows).length).toBe(before);
    });

    it("direct Super still works normally — leader only adds the prefix sequence", async () => {
      await loadLeaderConfig();
      const before = Object.keys(wmStore.getSnapshot().windows).length;

      press({ key: "q", code: "KeyQ", metaKey: true });

      expect(Object.keys(wmStore.getSnapshot().windows).length).toBe(before + 1);
    });
  });

  it("resyncs the WM model on a native fullscreenchange exit (Keyboard Lock unavailable/denied)", () => {
    // jsdom has no Fullscreen API — document.fullscreenElement is always undefined, the same
    // observable state as a real browser that exited fullscreen on its own (native Esc) without
    // ever granting navigator.keyboard.lock(). releaseCapture() is never invoked in that path;
    // only the fullscreenchange listener can bring the WM model back in sync.
    const w = wmStore.spawn("terminal");
    wmStore.toggleFullscreen(w.id);
    expect(wmStore.getSnapshot().windows[w.id]?.fullscreen).toBe(true);

    document.dispatchEvent(new Event("fullscreenchange"));

    expect(wmStore.getSnapshot().windows[w.id]?.fullscreen).toBe(false);
  });
});
