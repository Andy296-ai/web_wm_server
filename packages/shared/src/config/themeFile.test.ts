import { describe, expect, it } from "vitest";
import { DEFAULT_CONF } from "./defaults.js";
import { parseConf } from "./parser.js";
import { resolveConfig } from "./resolve.js";
import {
  applyThemeFile,
  exportThemeFile,
  parseThemeFile,
  THEME_FILE_KEYS,
  THEME_FILE_VERSION,
  type ThemeFile,
} from "./themeFile.js";

describe("exportThemeFile", () => {
  it("picks every THEME_FILE_KEYS value present in the conf, with the version marker", () => {
    const theme = exportThemeFile(DEFAULT_CONF);
    expect(theme.webosTheme).toBe(THEME_FILE_VERSION);
    expect(theme.fields["misc:accent"]).toBe("rgba(43d9adff)");
    expect(theme.fields["general:rounding"]).toBe("10");
    expect(theme.fields["decoration:blur:enabled"]).toBe("true");
  });

  it("omits keys the conf doesn't set, rather than inventing defaults", () => {
    const theme = exportThemeFile("general {\n    rounding = 4\n}\n");
    expect(theme.fields).toEqual({ "general:rounding": "4" });
  });

  it("includes misc:ui_font — the UI font is part of the look, not layout/hostname", () => {
    const theme = exportThemeFile(DEFAULT_CONF);
    expect(theme.fields["misc:ui_font"]).toBe("grotesk");
  });

  it("carries an optional name through when given", () => {
    const theme = exportThemeFile(DEFAULT_CONF, "Мой пресет");
    expect(theme.name).toBe("Мой пресет");
  });

  it("never emits a field key outside THEME_FILE_KEYS (no layout/binds/hostname leakage)", () => {
    const theme = exportThemeFile(DEFAULT_CONF);
    for (const key of Object.keys(theme.fields)) {
      expect(THEME_FILE_KEYS).toContain(key);
    }
    expect(theme.fields["general:layout"]).toBeUndefined();
    expect(theme.fields["misc:hostname"]).toBeUndefined();
    expect(theme.fields["misc:wallpaper_image"]).toBeUndefined();
  });
});

describe("parseThemeFile", () => {
  it("round-trips a file produced by exportThemeFile", () => {
    const exported = exportThemeFile(DEFAULT_CONF, "Waves");
    const parsed = parseThemeFile(JSON.stringify(exported));
    expect(parsed).toEqual(exported);
  });

  it("returns null for invalid JSON", () => {
    expect(parseThemeFile("{ not json")).toBeNull();
  });

  it("returns null for well-formed JSON missing the version marker", () => {
    expect(
      parseThemeFile(JSON.stringify({ fields: { "misc:accent": "rgba(ffffffff)" } })),
    ).toBeNull();
  });

  it("returns null for a wrong/future version number", () => {
    expect(
      parseThemeFile(
        JSON.stringify({ webosTheme: 2, fields: { "misc:accent": "rgba(ffffffff)" } }),
      ),
    ).toBeNull();
  });

  it("returns null when fields is missing or not an object", () => {
    expect(parseThemeFile(JSON.stringify({ webosTheme: THEME_FILE_VERSION }))).toBeNull();
    expect(
      parseThemeFile(JSON.stringify({ webosTheme: THEME_FILE_VERSION, fields: "nope" })),
    ).toBeNull();
  });

  it("drops unknown field keys instead of throwing (defense against a hand-edited/malicious file)", () => {
    const parsed = parseThemeFile(
      JSON.stringify({
        webosTheme: THEME_FILE_VERSION,
        fields: {
          "misc:accent": "rgba(ff0000ff)",
          "exec-once": "rm -rf /",
          "binds:0": "evil",
        },
      }),
    );
    expect(parsed?.fields).toEqual({ "misc:accent": "rgba(ff0000ff)" });
  });

  it("drops a field whose value isn't a string", () => {
    const parsed = parseThemeFile(
      JSON.stringify({
        webosTheme: THEME_FILE_VERSION,
        fields: { "general:rounding": 10 },
      }),
    );
    expect(parsed?.fields).toEqual({});
  });
});

describe("applyThemeFile", () => {
  it("writes every field onto the given conf text so it round-trips through parseConf/resolveConfig", () => {
    const theme: ThemeFile = {
      webosTheme: THEME_FILE_VERSION,
      fields: {
        "general:theme": "light",
        "misc:accent": "rgba(ff6b6bff)",
        "general:rounding": "2",
      },
    };
    const out = applyThemeFile(DEFAULT_CONF, theme);
    const { errors } = parseConf(out);
    expect(errors).toEqual([]);
    const config = resolveConfig(parseConf(out));
    expect(config.general.theme).toBe("light");
    expect(config.general.rounding).toBe(2);
    expect(config.misc.accent).toBe("rgba(255, 107, 107, 1.000)");
  });

  it("applies a UI font choice that resolveConfig then picks up", () => {
    const theme: ThemeFile = {
      webosTheme: THEME_FILE_VERSION,
      fields: { "misc:ui_font": "unbounded" },
    };
    const out = applyThemeFile(DEFAULT_CONF, theme);
    const config = resolveConfig(parseConf(out));
    expect(config.misc.uiFont).toBe("unbounded");
  });

  it("preserves fields/sections the theme file doesn't mention", () => {
    const theme: ThemeFile = {
      webosTheme: THEME_FILE_VERSION,
      fields: { "general:theme": "light" },
    };
    const out = applyThemeFile(DEFAULT_CONF, theme);
    expect(out).toContain("layout = dwindle");
    expect(out).toContain("bind = SUPER, Return, exec, terminal");
  });
});
