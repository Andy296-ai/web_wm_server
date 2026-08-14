import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseConf } from "../parser.js";
import { importCaelestia, type CaelestiaImportOptions } from "./caelestia.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_ROOT = path.join(__dirname, "__fixtures__");

/** Loads every file under `dir` into an absolute-path -> contents map, once, for the injected
 * `readFile`. These are curated, trimmed copies of a real Caelestia (Hyprland) dotfile tree —
 * see the task that introduced them for provenance; nothing sensitive (the source tree has a
 * couple of commented-out lines with literal proxy credentials that are deliberately NOT
 * reproduced here). */
function loadFixtureFiles(dir: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      for (const [k, v] of loadFixtureFiles(full)) map.set(k, v);
    } else {
      map.set(full, readFileSync(full, "utf8"));
    }
  }
  return map;
}

const FIXTURE_FILES = loadFixtureFiles(FIXTURES_ROOT);

function fixtureOptions(): CaelestiaImportOptions {
  return {
    homeDir: FIXTURES_ROOT,
    readFile: (absPath) => {
      const content = FIXTURE_FILES.get(absPath);
      if (content === undefined) throw new Error(`fixture not found: ${absPath}`);
      return content;
    },
  };
}

/** For dispatchers the trimmed real-derived fixture tree doesn't happen to use (workspace,
 * movetoworkspace, swapwindow, launcher, reload, exit) — a small synthetic single-file source,
 * kept inline rather than as a fixture file since it isn't derived from real dotfiles. */
function syntheticOptions(conf: string): CaelestiaImportOptions {
  return {
    homeDir: "/home/synthetic",
    readFile: (absPath) => {
      if (absPath === "/entry.conf") return conf;
      throw new Error(`unexpected read: ${absPath}`);
    },
  };
}

describe("importCaelestia — real-derived fixture tree", () => {
  const result = importCaelestia(path.join(FIXTURES_ROOT, "hyprland.conf"), fixtureOptions());

  it("produces text that parses with zero errors (valid webos.conf)", () => {
    const parsed = parseConf(result.text);
    expect(parsed.errors).toEqual([]);
  });

  it("recursively expands source= across variables.conf, scheme/current.conf, hyprland/*.conf", () => {
    const parsed = parseConf(result.text);
    // general.conf's `layout` and the $window*-driven fields all only appear if every
    // sourced file (several levels deep via $hl = $hypr/hyprland) was actually walked.
    expect(parsed.flat["general:layout"]).toBe("dwindle");
    expect(parsed.flat["general:gaps_in"]).toBe("5");
    expect(parsed.flat["general:gaps_out"]).toBe("10");
    expect(parsed.flat["general:border_size"]).toBe("2");
    expect(parsed.flat["general:rounding"]).toBe("10");
  });

  it("interpolates $var-in-string (rgba($primarye6) style) and chained path variables", () => {
    const parsed = parseConf(result.text);
    // $activeWindowBorderColour = rgba($primarye6); $primary = c6c6c6 (from scheme/current.conf,
    // reached only via the $hypr -> $hl -> hyprland/general.conf source chain).
    expect(parsed.flat["general:col.active_border"]).toBe("rgba(c6c6c6e6)");
    expect(parsed.flat["general:col.inactive_border"]).toBe("rgba(c6c6c611)");
  });

  it("maps $windowOpacity to both active and inactive decoration opacity", () => {
    const parsed = parseConf(result.text);
    expect(parsed.flat["decoration:active_opacity"]).toBe("0.95");
    expect(parsed.flat["decoration:inactive_opacity"]).toBe("0.95");
  });

  it("nests blur under decoration rather than as an independent top-level section", () => {
    const parsed = parseConf(result.text);
    expect(parsed.flat["decoration:blur:enabled"]).toBe("true");
    expect(parsed.flat["decoration:blur:size"]).toBe("8");
  });

  it("wraps a bare-hex palette variable into a webos.conf-parseable color for misc:accent", () => {
    const parsed = parseConf(result.text);
    // rgba(RRGGBBff), not #RRGGBB — webos.conf's comment-stripping treats " #" as a comment
    // marker, so a bare `#RRGGBB` value would be silently truncated to nothing.
    expect(parsed.flat["misc:accent"]).toBe("rgba(c6c6c6ff)");
  });

  it("maps movefocus l|r|u|d to focus l|r|u|d", () => {
    const focusL = result.text.match(/bind = SUPER, LEFT, focus, l/);
    const focusR = result.text.match(/bind = SUPER, RIGHT, focus, r/);
    expect(focusL).not.toBeNull();
    expect(focusR).not.toBeNull();
  });

  it("maps killactive, togglefloating and fullscreen through their $kb* variable pairs", () => {
    const { binds } = parseConf(result.text);
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: false,
      key: "Q",
      action: "killactive",
      arg: "",
    });
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: false,
      key: "W",
      action: "togglefloating",
      arg: "",
    });
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: false,
      key: "F",
      action: "fullscreen",
      arg: "",
    });
  });

  it("maps exec+app for $terminal/$editor/$fileExplorer to their Tide AppIds, drops $browser", () => {
    const { binds } = parseConf(result.text);
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: false,
      key: "T",
      action: "exec",
      arg: "terminal",
    });
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: false,
      key: "C",
      action: "exec",
      arg: "editor",
    });
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: false,
      key: "E",
      action: "exec",
      arg: "files",
    });
    expect(binds.find((b) => b.key === "B")).toBeUndefined();
  });

  it("recognizes a hardcoded app binary (not routed through the $terminal variable) the same way", () => {
    const { binds } = parseConf(result.text);
    // `bind = SUPER, d, exec, foot --app-id footFloat` — "foot" is $terminal's resolved value,
    // referenced directly rather than via $terminal; see docs/decisions.md.
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: false,
      key: "D",
      action: "exec",
      arg: "terminal",
    });
  });

  it("infers resize l/r/u/d from resizeactive's pixel-delta arg, through the bindd description field", () => {
    const { binds } = parseConf(result.text);
    for (const [key, dir] of [
      ["RIGHT", "r"],
      ["LEFT", "l"],
      ["UP", "u"],
      ["DOWN", "d"],
    ] as const) {
      expect(binds).toContainEqual({
        s: true,
        c: false,
        a: false,
        h: true,
        key,
        action: "resize",
        arg: dir,
      });
    }
  });

  it("emits a CSS custom-property layer for the bare-hex palette entries only", () => {
    expect(result.css).toContain("--primary: #c6c6c6;");
    expect(result.css).toContain("--onSurfaceVariant: #c6c6c6;");
    expect(result.css).toContain("--onPrimary: #303030;");
    expect(result.css).toContain("--surface: #131313;");
    expect(result.css).toContain("--background: #131313;");
    expect(result.css).toContain("--onBackground: #e3e3e3;");
    // non-color vars (app names, kb* mod+key pairs, numeric-but-not-6-hex-digit values) must
    // never be mistaken for palette entries.
    expect(result.css).not.toContain("--terminal");
    expect(result.css).not.toContain("--kbCloseWindow");
    expect(result.css).not.toContain("--windowGapsIn");
  });

  it("collects a warning for every unmappable bind, citing the source line", () => {
    const reasons = result.warnings.map((w) => w.reason).join("\n");
    expect(result.warnings.length).toBe(10);
    expect(reasons).toMatch(/неизвестный диспетчер: centerWindow/);
    expect(reasons).toMatch(/неизвестная exec-цель/); // $browser
    expect(reasons).toMatch(/неизвестный диспетчер: global/);
    expect(reasons).toMatch(/неподдерживаемая клавиша: "XF86AudioMute"/);
    expect(reasons).toMatch(/bindm: мышиный drag-бинд/);
    expect(reasons).toMatch(/неподдерживаемая клавиша: "Super_L"/);
    expect(reasons).toMatch(/неподдерживаемая клавиша: "catchall"/);
    expect(reasons).toMatch(/неизвестный диспетчер: moveoutofgroup/);
    expect(reasons).toMatch(/workspace: не абсолютный номер \(\+1\)/);
    expect(reasons).toMatch(/movetoworkspace: не абсолютный номер \(special:special\)/);

    // every warning must be traceable back to a real source file + line.
    for (const w of result.warnings) {
      expect(w.file).toMatch(/keybinds\.conf$/);
      expect(w.line).toBeGreaterThan(0);
      expect(w.raw.length).toBeGreaterThan(0);
    }
  });

  it("never emits the commented-out proxy-credentials line some real hyprland.conf files have", () => {
    // Guards against a fixture ever being "refreshed" from the real tree by a blind copy.
    expect(result.text).not.toMatch(/http_proxy|MgCND4gf/);
  });
});

describe("importCaelestia — dispatchers not exercised by the trimmed real-derived fixture", () => {
  it("maps workspace N with an absolute arg, drops relative/special ones", () => {
    const result = importCaelestia(
      "/entry.conf",
      syntheticOptions(`
bind = SUPER, 3, workspace, 3
bind = SUPER, 0, workspace, 0
binde = SUPER CTRL, right, workspace, +1
`),
    );
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]?.reason).toMatch(/workspace: не абсолютный номер \(\+1\)/);
    const { binds } = parseConf(result.text);
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: false,
      key: "3",
      action: "workspace",
      arg: "3",
    });
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: false,
      key: "0",
      action: "workspace",
      arg: "0",
    });
  });

  it("maps movetoworkspace N with an absolute arg", () => {
    const result = importCaelestia(
      "/entry.conf",
      syntheticOptions(`bind = SUPER SHIFT, 5, movetoworkspace, 5`),
    );
    expect(result.warnings).toEqual([]);
    const { binds } = parseConf(result.text);
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: true,
      key: "5",
      action: "movetoworkspace",
      arg: "5",
    });
  });

  it("maps swapwindow l|r|u|d to swap l|r|u|d", () => {
    const result = importCaelestia(
      "/entry.conf",
      syntheticOptions(`bind = SUPER SHIFT, left, swapwindow, l`),
    );
    expect(result.warnings).toEqual([]);
    const { binds } = parseConf(result.text);
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: true,
      key: "LEFT",
      action: "swap",
      arg: "l",
    });
  });

  it("maps launcher, launcher-toggle.fish, and caelestia:launcher to the launcher action", () => {
    const result = importCaelestia(
      "/entry.conf",
      syntheticOptions(`
bind = SUPER, Space, launcher
bind = SUPER, R, launcher-toggle.fish
bind = SUPER, A, caelestia:launcher
`),
    );
    expect(result.warnings).toEqual([]);
    const { binds } = parseConf(result.text);
    expect(binds.filter((b) => b.action === "launcher")).toHaveLength(3);
  });

  it("maps reload and exit", () => {
    const result = importCaelestia(
      "/entry.conf",
      syntheticOptions(`
bind = SUPER SHIFT, E, reload
bind = SUPER SHIFT, Q, exit
`),
    );
    expect(result.warnings).toEqual([]);
    const { binds } = parseConf(result.text);
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: true,
      key: "E",
      action: "reload",
      arg: "",
    });
    expect(binds).toContainEqual({
      s: true,
      c: false,
      a: false,
      h: true,
      key: "Q",
      action: "exit",
      arg: "",
    });
  });

  it("accepts both '+'-joined and space-joined modifier chords", () => {
    const result = importCaelestia(
      "/entry.conf",
      syntheticOptions(`
bind = Ctrl+Super+Alt, R, reload
bind = Ctrl Super Alt, T, exit
`),
    );
    expect(result.warnings).toEqual([]);
    const { binds } = parseConf(result.text);
    expect(binds).toContainEqual({
      s: true,
      c: true,
      a: true,
      h: false,
      key: "R",
      action: "reload",
      arg: "",
    });
    expect(binds).toContainEqual({
      s: true,
      c: true,
      a: true,
      h: false,
      key: "T",
      action: "exit",
      arg: "",
    });
  });

  it("does not misinterpret an unrelated key=value line that happens to start with 'bind'", () => {
    const result = importCaelestia(
      "/entry.conf",
      syntheticOptions(`
binds {
    scroll_event_delay = 0
}
bind = SUPER, Q, killactive
`),
    );
    expect(result.warnings).toEqual([]);
    const { binds } = parseConf(result.text);
    expect(binds).toHaveLength(1);
    expect(binds[0]?.action).toBe("killactive");
  });
});
