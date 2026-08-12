import { describe, expect, it } from "vitest";
import { DEFAULT_CONF } from "./defaults.js";
import { parseBind, parseConf } from "./parser.js";

describe("parseConf", () => {
  it("parses nested sections into a flat colon-joined map", () => {
    const { flat, errors } = parseConf(`
general {
    layout = dwindle
    gaps_in = 6
}
decoration {
    blur {
        enabled = true
        size = 6
    }
}
`);
    expect(errors).toEqual([]);
    expect(flat["general:layout"]).toBe("dwindle");
    expect(flat["general:gaps_in"]).toBe("6");
    expect(flat["decoration:blur:enabled"]).toBe("true");
    expect(flat["decoration:blur:size"]).toBe("6");
  });

  it("strips # comments, but only when preceded by start-of-line or whitespace", () => {
    const { flat } = parseConf(`
general {
    gaps_in = 6 # inline comment
    # full line comment
    gaps_out = 14
}
`);
    expect(flat["general:gaps_in"]).toBe("6");
    expect(flat["general:gaps_out"]).toBe("14");
  });

  it("substitutes variables, preferring the longest name on prefix collisions", () => {
    const { flat } = parseConf(`
$accent  = teal
$accent2 = blue
general {
    col.active_border = $accent $accent2
}
`);
    expect(flat["general:col.active_border"]).toBe("teal blue");
  });

  it("collects exec-once and bind lines separately from the flat map", () => {
    const { flat, binds, execs } = parseConf(`
exec-once = terminal
bind = SUPER, Q, exec, terminal
bind = SUPER SHIFT, Left, swap, l
`);
    expect(execs).toEqual(["terminal"]);
    expect(binds).toHaveLength(2);
    expect(binds[0]).toMatchObject({ s: true, key: "Q", action: "exec", arg: "terminal" });
    expect(binds[1]).toMatchObject({ s: true, h: true, key: "LEFT", action: "swap", arg: "l" });
    expect(Object.keys(flat)).toHaveLength(0);
  });

  it("reports a line-numbered error for a line missing '='", () => {
    const { errors } = parseConf(`general {\n    layout\n}`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ line: 2 });
  });

  it("reports a line-numbered error for an extra closing brace", () => {
    const { errors } = parseConf(`general {\n}\n}`);
    expect(errors.some((e) => e.line === 3)).toBe(true);
  });

  it("reports the opening line of an unclosed section", () => {
    const { errors } = parseConf(`general {\n    layout = dwindle`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ line: 1 });
  });

  it("drops an invalid bind (too few parts) as an error, not a silent no-op", () => {
    const { errors, binds } = parseConf(`bind = SUPER, Q`);
    expect(binds).toHaveLength(0);
    expect(errors).toHaveLength(1);
  });

  it("parses the shipped DEFAULT_CONF without errors and with every default bind", () => {
    const { errors, binds, flat } = parseConf(DEFAULT_CONF);
    expect(errors).toEqual([]);
    expect(binds.length).toBeGreaterThanOrEqual(38);
    expect(flat["general:layout"]).toBe("dwindle");
    expect(flat["misc:hostname"]).toBe("webos");
  });
});

describe("parseBind", () => {
  it("normalizes Return/Enter and space/Space to canonical key names", () => {
    expect(parseBind("SUPER, Return, exec, terminal", 1).bind?.key).toBe("ENTER");
    expect(parseBind("SUPER, Space, launcher", 1).bind?.key).toBe("SPACE");
  });

  it("recognizes MOD4/MOD1 aliases for SUPER/ALT", () => {
    const { bind } = parseBind("MOD4 MOD1, X, exec, foo", 1);
    expect(bind).toMatchObject({ s: true, a: true, c: false, h: false });
  });
});
