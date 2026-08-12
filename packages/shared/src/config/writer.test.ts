import { describe, expect, it } from "vitest";
import { parseConf } from "./parser.js";
import { setConfigValue } from "./writer.js";

describe("setConfigValue", () => {
  it("edits a top-level key in place, preserving comments on other lines", () => {
    const text = `general {\n    # zazor mezhdu oknami\n    gaps_in = 6\n    gaps_out = 14\n}\n`;
    const out = setConfigValue(text, "general:gaps_in", "10");
    expect(out).toContain("gaps_in = 10");
    expect(out).toContain("# zazor mezhdu oknami");
    expect(out).toContain("gaps_out = 14");
  });

  it("edits a nested key without corrupting the parent section (blur.size bug fix)", () => {
    const text = `decoration {\n    inactive_opacity = 0.86\n    blur {\n        enabled = true\n        size = 6\n    }\n}\n`;
    const out = setConfigValue(text, "decoration:blur:size", "10");
    const { flat, errors } = parseConf(out);
    expect(errors).toEqual([]);
    expect(flat["decoration:blur:size"]).toBe("10");
    expect(flat["decoration:inactive_opacity"]).toBe("0.86");
    // must not have appended a bogus flat "blur:size" line at the decoration level
    expect(out.match(/size = 10/g)).toHaveLength(1);
  });

  it("does not touch a same-named key belonging to a sibling nested section", () => {
    const text = `decoration {\n    blur {\n        size = 6\n    }\n}\nanimations {\n    size = 99\n}\n`;
    const out = setConfigValue(text, "decoration:blur:size", "10");
    expect(out).toContain("size = 10");
    expect(out).toContain("size = 99");
  });

  it("inserts a new key when the section exists but the key doesn't", () => {
    const text = `general {\n    layout = dwindle\n}\n`;
    const out = setConfigValue(text, "general:rounding", "12");
    const { flat, errors } = parseConf(out);
    expect(errors).toEqual([]);
    expect(flat["general:rounding"]).toBe("12");
    expect(flat["general:layout"]).toBe("dwindle");
  });

  it("creates missing nested sections from scratch", () => {
    const text = `general {\n    layout = dwindle\n}\n`;
    const out = setConfigValue(text, "decoration:blur:size", "8");
    const { flat, errors } = parseConf(out);
    expect(errors).toEqual([]);
    expect(flat["decoration:blur:size"]).toBe("8");
    expect(flat["general:layout"]).toBe("dwindle");
  });

  it("creates a missing child section inside an existing parent section", () => {
    const text = `decoration {\n    inactive_opacity = 0.86\n}\n`;
    const out = setConfigValue(text, "decoration:blur:size", "8");
    const { flat, errors } = parseConf(out);
    expect(errors).toEqual([]);
    expect(flat["decoration:blur:size"]).toBe("8");
    expect(flat["decoration:inactive_opacity"]).toBe("0.86");
  });

  it("round-trips repeated writes without accumulating duplicate keys", () => {
    let text = `general {\n    rounding = 10\n}\n`;
    text = setConfigValue(text, "general:rounding", "12");
    text = setConfigValue(text, "general:rounding", "14");
    const { flat } = parseConf(text);
    expect(flat["general:rounding"]).toBe("14");
    expect(text.match(/rounding =/g)).toHaveLength(1);
  });
});
