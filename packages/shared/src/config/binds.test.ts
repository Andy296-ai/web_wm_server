import { describe, expect, it } from "vitest";
import { addBind, removeBindAt, serializeBind } from "./binds.js";
import { parseConf } from "./parser.js";

describe("serializeBind", () => {
  it("joins mods with spaces and omits an empty arg", () => {
    expect(
      serializeBind({ s: true, c: false, a: false, h: true, key: "E", action: "reload", arg: "" }),
    ).toBe("bind = SUPER SHIFT, E, reload");
  });

  it("keeps a trailing arg when present", () => {
    expect(
      serializeBind({
        s: true,
        c: false,
        a: false,
        h: false,
        key: "F",
        action: "exec",
        arg: "files",
      }),
    ).toBe("bind = SUPER, F, exec, files");
  });

  it("renders no mods as an empty first field", () => {
    expect(
      serializeBind({
        s: false,
        c: false,
        a: false,
        h: false,
        key: "TAB",
        action: "cyclefocus",
        arg: "",
      }),
    ).toBe("bind = , TAB, cyclefocus");
  });
});

describe("addBind", () => {
  it("inserts right after the last existing bind line", () => {
    const text = "bind = SUPER, Q, exec, terminal\ngeneral {\n}\n";
    const out = addBind(text, {
      s: true,
      c: false,
      a: false,
      h: false,
      key: "F",
      action: "exec",
      arg: "files",
    });
    expect(out.split("\n")).toEqual([
      "bind = SUPER, Q, exec, terminal",
      "bind = SUPER, F, exec, files",
      "general {",
      "}",
      "",
    ]);
  });

  it("appends at the end of the file when there are no existing binds", () => {
    const text = "general {\n    layout = master\n}\n";
    const out = addBind(text, {
      s: true,
      c: false,
      a: false,
      h: false,
      key: "Q",
      action: "exec",
      arg: "terminal",
    });
    expect(out).toBe("general {\n    layout = master\n}\nbind = SUPER, Q, exec, terminal\n");
  });

  it("round-trips through parseConf/parseBind with no errors", () => {
    const out = addBind("", {
      s: true,
      c: true,
      a: false,
      h: true,
      key: "LEFT",
      action: "resize",
      arg: "l",
    });
    const { errors, binds } = parseConf(out);
    expect(errors).toEqual([]);
    expect(binds).toEqual([
      { s: true, c: true, a: false, h: true, key: "LEFT", action: "resize", arg: "l" },
    ]);
  });
});

describe("removeBindAt", () => {
  it("removes the Nth bind line, matching config.binds' index", () => {
    const text =
      "bind = SUPER, Q, exec, terminal\nbind = SUPER, F, exec, files\nbind = SUPER, C, killactive\n";
    const out = removeBindAt(text, 1);
    const { binds } = parseConf(out);
    expect(binds.map((b) => b.action)).toEqual(["exec", "killactive"]);
    expect(binds[0]?.arg).toBe("terminal");
  });

  it("is a no-op for an out-of-range index", () => {
    const text = "bind = SUPER, Q, exec, terminal\n";
    expect(removeBindAt(text, 5)).toBe(text);
  });

  it("doesn't touch unrelated lines", () => {
    const text = "bind = SUPER, Q, exec, terminal\ngeneral {\n    layout = master\n}\n";
    const out = removeBindAt(text, 0);
    expect(out).toBe("general {\n    layout = master\n}\n");
  });
});
