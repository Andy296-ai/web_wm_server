// @vitest-environment jsdom
import { DEFAULT_CONF, parseConf } from "@webos-tide/shared";
import { describe, expect, it } from "vitest";
import { matchBind, modsFromEvent, normKey } from "./keybinds";

describe("normKey", () => {
  it("uppercases single letters via their KeyX code", () => {
    expect(normKey({ code: "KeyQ", key: "q" })).toBe("Q");
    expect(normKey({ code: "KeyF", key: "f" })).toBe("F");
  });

  it("passes digits through via their DigitX code", () => {
    expect(normKey({ code: "Digit1", key: "1" })).toBe("1");
    expect(normKey({ code: "Digit0", key: "0" })).toBe("0");
  });

  it("normalizes space and slash to canonical uppercase names", () => {
    expect(normKey({ code: "Space", key: " " })).toBe("SPACE");
    expect(normKey({ code: "Slash", key: "/" })).toBe("SLASH");
  });

  it("strips the Arrow prefix and uppercases the rest", () => {
    expect(normKey({ code: "ArrowLeft", key: "ArrowLeft" })).toBe("LEFT");
    expect(normKey({ code: "ArrowRight", key: "ArrowRight" })).toBe("RIGHT");
    expect(normKey({ code: "ArrowUp", key: "ArrowUp" })).toBe("UP");
    expect(normKey({ code: "ArrowDown", key: "ArrowDown" })).toBe("DOWN");
  });

  it("uppercases multi-character keys instead of returning them mixed-case (prototype bug fix)", () => {
    expect(normKey({ code: "Enter", key: "Enter" })).toBe("ENTER");
    expect(normKey({ code: "Tab", key: "Tab" })).toBe("TAB");
    expect(normKey({ code: "Escape", key: "Escape" })).toBe("ESCAPE");
  });
});

describe("modsFromEvent", () => {
  it("maps the four modifier flags", () => {
    expect(modsFromEvent({ metaKey: true, ctrlKey: false, altKey: true, shiftKey: false })).toEqual(
      { s: true, c: false, a: true, h: false },
    );
  });
});

describe("matchBind", () => {
  it("matches only when mods and key both match exactly", () => {
    const binds = [
      { s: true, c: false, a: false, h: false, key: "Q", action: "exec", arg: "terminal" },
    ];
    expect(matchBind(binds, "Q", { s: true, c: false, a: false, h: false })).toBe(binds[0]);
    expect(matchBind(binds, "Q", { s: true, c: true, a: false, h: false })).toBeNull();
    expect(matchBind(binds, "W", { s: true, c: false, a: false, h: false })).toBeNull();
  });

  it("every default-config bind is reachable by some real KeyboardEvent-shaped input", () => {
    // This is the actual regression test for the normKey/parseBind case-mismatch bug: for every
    // bind in the shipped DEFAULT_CONF, simulate the KeyboardEvent that a user pressing that
    // exact combo would produce, and confirm matchBind finds it.
    const { binds } = parseConf(DEFAULT_CONF);
    expect(binds.length).toBeGreaterThan(0);

    for (const bind of binds) {
      const evt = syntheticEventFor(bind.key);
      const key = normKey(evt);
      const found = matchBind(binds, key, { s: bind.s, c: bind.c, a: bind.a, h: bind.h });
      expect(found, `bind ${JSON.stringify(bind)} unreachable via normKey("${key}")`).toBe(bind);
    }
  });
});

/** Builds a plausible {code, key} pair for a canonical uppercased Bind.key, mirroring what a
 * real browser KeyboardEvent would carry for that physical key. */
function syntheticEventFor(canonicalKey: string): { code: string; key: string } {
  if (canonicalKey === "SPACE") return { code: "Space", key: " " };
  if (canonicalKey === "SLASH") return { code: "Slash", key: "/" };
  if (canonicalKey === "ENTER") return { code: "Enter", key: "Enter" };
  if (canonicalKey === "TAB") return { code: "Tab", key: "Tab" };
  if (["LEFT", "RIGHT", "UP", "DOWN"].includes(canonicalKey)) {
    const arrow = canonicalKey[0] + canonicalKey.slice(1).toLowerCase();
    return { code: `Arrow${arrow}`, key: `Arrow${arrow}` };
  }
  if (/^[0-9]$/.test(canonicalKey)) return { code: `Digit${canonicalKey}`, key: canonicalKey };
  if (/^[A-Z]$/.test(canonicalKey))
    return { code: `Key${canonicalKey}`, key: canonicalKey.toLowerCase() };
  return { code: canonicalKey, key: canonicalKey };
}
