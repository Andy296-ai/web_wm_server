// @vitest-environment jsdom
import { DEFAULT_CONF, parseConf, resolveConfig } from "@webos-tide/shared";
import { describe, expect, it } from "vitest";
import { applyCssVars } from "./applyCssVars";

describe("applyCssVars", () => {
  it("sets geometry, color, opacity and animation vars from a resolved config", () => {
    const config = resolveConfig(parseConf(DEFAULT_CONF));
    const el = document.createElement("div");
    applyCssVars(config, el);

    expect(el.style.getPropertyValue("--acc")).toBe("rgb(67, 217, 173)");
    expect(el.style.getPropertyValue("--r")).toBe("10px");
    expect(el.style.getPropertyValue("--bs")).toBe("2px");
    expect(el.style.getPropertyValue("--blurpx")).toBe("6px");
    expect(el.style.getPropertyValue("--inop")).toBe("0.86");
    expect(el.style.getPropertyValue("--activeop")).toBe("1");
    expect(el.style.getPropertyValue("--grad")).toContain("linear-gradient");
    expect(el.classList.contains("noblur")).toBe(false);
  });

  it("maps animation speed to a clamped duration, and 0ms when animations are disabled", () => {
    const enabled = resolveConfig(
      parseConf(`animations {\n    enabled = true\n    speed = 8\n}\n`),
    );
    const el1 = document.createElement("div");
    applyCssVars(enabled, el1);
    expect(el1.style.getPropertyValue("--anim")).toBe("248ms"); // 520 - 8*34

    const disabled = resolveConfig(parseConf(`animations {\n    enabled = false\n}\n`));
    const el2 = document.createElement("div");
    applyCssVars(disabled, el2);
    expect(el2.style.getPropertyValue("--anim")).toBe("0ms");
  });

  it("toggles the noblur class based on decoration.blur.enabled", () => {
    const config = resolveConfig(
      parseConf(`decoration {\n    blur {\n        enabled = false\n    }\n}\n`),
    );
    const el = document.createElement("div");
    applyCssVars(config, el);
    expect(el.classList.contains("noblur")).toBe(true);
  });

  it("defaults --body to Space Grotesk", () => {
    const config = resolveConfig(parseConf(DEFAULT_CONF));
    const el = document.createElement("div");
    applyCssVars(config, el);
    expect(el.style.getPropertyValue("--body")).toContain("Space Grotesk");
  });

  it("switches --body to the configured UI font", () => {
    const config = resolveConfig(parseConf(`misc {\n    ui_font = unbounded\n}\n`));
    const el = document.createElement("div");
    applyCssVars(config, el);
    expect(el.style.getPropertyValue("--body")).toContain("Unbounded");
  });

  it("switching to the mono UI font doesn't change --mono itself", () => {
    const config = resolveConfig(parseConf(`misc {\n    ui_font = mono\n}\n`));
    const el = document.createElement("div");
    applyCssVars(config, el);
    expect(el.style.getPropertyValue("--body")).toContain("JetBrains Mono");
    expect(el.style.getPropertyValue("--mono")).toBe(""); // never set by applyCssVars — stays :root's fixed value
  });
});
