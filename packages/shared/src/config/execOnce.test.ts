import { describe, expect, it } from "vitest";
import { addExecOnce, listExecOnce, removeExecOnce } from "./execOnce.js";
import { parseConf } from "./parser.js";

describe("listExecOnce", () => {
  it("returns every exec-once value in source order", () => {
    const text = "exec-once = terminal\ngeneral {\n    layout = master\n}\nexec-once = files\n";
    expect(listExecOnce(text)).toEqual(["terminal", "files"]);
  });

  it("returns an empty array when there are none", () => {
    expect(listExecOnce("general {\n    layout = master\n}\n")).toEqual([]);
  });
});

describe("addExecOnce", () => {
  it("inserts right after the last existing exec-once line", () => {
    const text = "exec-once = terminal\ngeneral {\n    layout = master\n}\n";
    const out = addExecOnce(text, "files");
    expect(out.split("\n")).toEqual([
      "exec-once = terminal",
      "exec-once = files",
      "general {",
      "    layout = master",
      "}",
      "",
    ]);
  });

  it("groups a new entry after the LAST of several existing ones, not the first", () => {
    const text = "exec-once = terminal\nexec-once = files\ngeneral {\n}\n";
    const out = addExecOnce(text, "notes");
    expect(listExecOnce(out)).toEqual(["terminal", "files", "notes"]);
  });

  it("appends at the end of the file when there are no existing exec-once lines", () => {
    const text = "general {\n    layout = master\n}\n";
    const out = addExecOnce(text, "terminal");
    expect(out).toBe("general {\n    layout = master\n}\nexec-once = terminal\n");
  });

  it("handles an empty file", () => {
    expect(addExecOnce("", "terminal")).toBe("exec-once = terminal\n");
  });

  it("round-trips through parseConf with no errors", () => {
    const out = addExecOnce("general {\n    layout = master\n}\n", "files");
    const { errors, execs } = parseConf(out);
    expect(errors).toEqual([]);
    expect(execs).toEqual(["files"]);
  });
});

describe("removeExecOnce", () => {
  it("removes the matching line", () => {
    const text = "exec-once = terminal\nexec-once = files\n";
    const out = removeExecOnce(text, "terminal");
    expect(listExecOnce(out)).toEqual(["files"]);
  });

  it("removes only the first match when a value is duplicated", () => {
    const text = "exec-once = terminal\nexec-once = terminal\n";
    const out = removeExecOnce(text, "terminal");
    expect(listExecOnce(out)).toEqual(["terminal"]);
  });

  it("is a no-op when the target isn't present", () => {
    const text = "exec-once = terminal\n";
    expect(removeExecOnce(text, "files")).toBe(text);
  });

  it("doesn't touch unrelated lines", () => {
    const text = "exec-once = terminal\ngeneral {\n    layout = master\n}\n";
    const out = removeExecOnce(text, "terminal");
    expect(out).toBe("general {\n    layout = master\n}\n");
  });
});
