import { describe, expect, it } from "vitest";
import { DEFAULT_CONF } from "./defaults.js";
import { parseConf } from "./parser.js";
import { resolveConfig } from "./resolve.js";

describe("resolveConfig", () => {
  it("resolves the shipped DEFAULT_CONF into fully-typed values", () => {
    const config = resolveConfig(parseConf(DEFAULT_CONF));
    expect(config.general.layout).toBe("dwindle");
    expect(config.general.gapsIn).toBe(6);
    expect(config.general.gapsOut).toBe(14);
    expect(config.general.activeBorder).toContain("linear-gradient");
    expect(config.decoration.blurEnabled).toBe(true);
    expect(config.decoration.blurSize).toBe(6);
    expect(config.misc.wallpaper).toBe("waves");
    expect(config.misc.accentRgb).toEqual([67, 217, 173]);
    expect(config.binds.length).toBeGreaterThan(0);
    expect(config.execs).toEqual(["terminal"]);
  });

  it("falls back to defaults for missing keys", () => {
    const config = resolveConfig(parseConf(""));
    expect(config.general.layout).toBe("dwindle");
    expect(config.general.gapsIn).toBe(6);
    expect(config.misc.hostname).toBe("webos");
  });

  it("falls back to dwindle for an invalid layout value instead of throwing", () => {
    const config = resolveConfig(parseConf(`general {\n    layout = spiral\n}\n`));
    expect(config.general.layout).toBe("dwindle");
  });

  it("clamps opacity into [0, 1]", () => {
    const config = resolveConfig(
      parseConf(`decoration {\n    active_opacity = 4\n    inactive_opacity = -1\n}\n`),
    );
    expect(config.decoration.activeOpacity).toBe(1);
    expect(config.decoration.inactiveOpacity).toBe(0);
  });

  it("implements active_opacity independently from inactive_opacity", () => {
    const config = resolveConfig(
      parseConf(`decoration {\n    active_opacity = 0.5\n    inactive_opacity = 0.9\n}\n`),
    );
    expect(config.decoration.activeOpacity).toBe(0.5);
    expect(config.decoration.inactiveOpacity).toBe(0.9);
  });

  it("falls back to the waves wallpaper for an unknown name", () => {
    const config = resolveConfig(parseConf(`misc {\n    wallpaper = nonexistent\n}\n`));
    expect(config.misc.wallpaper).toBe("waves");
  });

  it("treats a single-color active_border as a flat gradient for uniform CSS usage", () => {
    const config = resolveConfig(
      parseConf(`general {\n    col.active_border = rgba(ff0000ff)\n}\n`),
    );
    expect(config.general.activeBorder).toBe(
      "linear-gradient(0deg, rgba(255, 0, 0, 1.000), rgba(255, 0, 0, 1.000))",
    );
  });

  it("defaults the raster wallpaper fields to an empty image (procedural fallback) and cover fit", () => {
    const config = resolveConfig(parseConf(""));
    expect(config.misc.wallpaperImage).toBe("");
    expect(config.misc.wallpaperFit).toBe("cover");
    expect(config.misc.wallpaperBlur).toBe(0);
    expect(config.misc.wallpaperDim).toBe(0);
  });

  it("resolves a raster wallpaper's path/fit/blur/dim", () => {
    const config = resolveConfig(
      parseConf(
        `misc {\n    wallpaper_image = pics/sunset.jpg\n    wallpaper_fit = tile\n    wallpaper_blur = 12\n    wallpaper_dim = 0.4\n}\n`,
      ),
    );
    expect(config.misc.wallpaperImage).toBe("pics/sunset.jpg");
    expect(config.misc.wallpaperFit).toBe("tile");
    expect(config.misc.wallpaperBlur).toBe(12);
    expect(config.misc.wallpaperDim).toBe(0.4);
  });

  it("falls back to cover for an unknown wallpaper_fit instead of throwing", () => {
    const config = resolveConfig(parseConf(`misc {\n    wallpaper_fit = stretch\n}\n`));
    expect(config.misc.wallpaperFit).toBe("cover");
  });

  it("clamps wallpaper_blur into [0, 40] and wallpaper_dim into [0, 1]", () => {
    const config = resolveConfig(
      parseConf(`misc {\n    wallpaper_blur = 999\n    wallpaper_dim = 5\n}\n`),
    );
    expect(config.misc.wallpaperBlur).toBe(40);
    expect(config.misc.wallpaperDim).toBe(1);
  });

  it("defaults the slideshow fields to disabled/30s", () => {
    const config = resolveConfig(parseConf(""));
    expect(config.misc.slideshowEnabled).toBe(false);
    expect(config.misc.slideshowDir).toBe("");
    expect(config.misc.slideshowIntervalSec).toBe(30);
  });

  it("resolves slideshow_enabled/_dir/_interval", () => {
    const config = resolveConfig(
      parseConf(
        `misc {\n    slideshow_enabled = true\n    slideshow_dir = pics\n    slideshow_interval = 10\n}\n`,
      ),
    );
    expect(config.misc.slideshowEnabled).toBe(true);
    expect(config.misc.slideshowDir).toBe("pics");
    expect(config.misc.slideshowIntervalSec).toBe(10);
  });

  it("clamps slideshow_interval into [3, 3600]", () => {
    const config = resolveConfig(parseConf(`misc {\n    slideshow_interval = 0\n}\n`));
    expect(config.misc.slideshowIntervalSec).toBe(3);
  });

  it("defaults general.theme to dark", () => {
    const config = resolveConfig(parseConf(""));
    expect(config.general.theme).toBe("dark");
  });

  it("resolves an explicit light theme", () => {
    const config = resolveConfig(parseConf(`general {\n    theme = light\n}\n`));
    expect(config.general.theme).toBe("light");
  });

  it("is case-insensitive when resolving theme", () => {
    const config = resolveConfig(parseConf(`general {\n    theme = LIGHT\n}\n`));
    expect(config.general.theme).toBe("light");
  });

  it("falls back to dark for an invalid theme value instead of throwing", () => {
    const config = resolveConfig(parseConf(`general {\n    theme = solarized\n}\n`));
    expect(config.general.theme).toBe("dark");
  });

  it("defaults apps.* extension lists to the built-in categories", () => {
    const config = resolveConfig(parseConf(""));
    expect(config.apps.pdfExt).toEqual(["pdf"]);
    expect(config.apps.imageExt).toContain("png");
  });

  it("resolves a custom, comma-separated extension list, trimmed and lowercased", () => {
    const config = resolveConfig(parseConf(`apps {\n    audio_ext = MP3, Flac ,opus\n}\n`));
    expect(config.apps.audioExt).toEqual(["mp3", "flac", "opus"]);
  });

  it("falls back to the default list for an empty apps.* value instead of opening nothing", () => {
    const config = resolveConfig(parseConf(`apps {\n    image_ext = \n}\n`));
    expect(config.apps.imageExt).toEqual([
      "png",
      "jpg",
      "jpeg",
      "gif",
      "webp",
      "svg",
      "bmp",
      "avif",
    ]);
  });

  it("defaults the dock to enabled with terminal/files/conf pinned", () => {
    const config = resolveConfig(parseConf(""));
    expect(config.dock.enabled).toBe(true);
    expect(config.dock.apps).toEqual(["terminal", "files", "conf"]);
  });

  it("resolves a custom dock app list", () => {
    const config = resolveConfig(parseConf(`dock {\n    apps = terminal,notes\n}\n`));
    expect(config.dock.apps).toEqual(["terminal", "notes"]);
  });

  it("treats an explicit empty dock.apps as a deliberate empty dock, not a fallback", () => {
    const config = resolveConfig(parseConf(`dock {\n    apps = \n}\n`));
    expect(config.dock.apps).toEqual([]);
  });

  it("resolves dock.enabled = false", () => {
    const config = resolveConfig(parseConf(`dock {\n    enabled = false\n}\n`));
    expect(config.dock.enabled).toBe(false);
  });

  it("defaults widgets to enabled with no weather location configured", () => {
    const config = resolveConfig(parseConf(""));
    expect(config.widgets.enabled).toBe(true);
    expect(config.widgets.weatherLocation).toBe("");
  });

  it("resolves a configured weather location", () => {
    const config = resolveConfig(parseConf(`widgets {\n    weather_location = Moscow\n}\n`));
    expect(config.widgets.weatherLocation).toBe("Moscow");
  });

  it("resolves widgets.enabled = false", () => {
    const config = resolveConfig(parseConf(`widgets {\n    enabled = false\n}\n`));
    expect(config.widgets.enabled).toBe(false);
  });

  it("defaults the UI font to grotesk", () => {
    const config = resolveConfig(parseConf(""));
    expect(config.misc.uiFont).toBe("grotesk");
  });

  it("resolves a configured UI font, case-insensitively", () => {
    const config = resolveConfig(parseConf(`misc {\n    ui_font = UNBOUNDED\n}\n`));
    expect(config.misc.uiFont).toBe("unbounded");
  });

  it("falls back to grotesk for an unknown ui_font value instead of throwing", () => {
    const config = resolveConfig(parseConf(`misc {\n    ui_font = comicsans\n}\n`));
    expect(config.misc.uiFont).toBe("grotesk");
  });
});
