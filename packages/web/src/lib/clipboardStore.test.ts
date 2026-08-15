// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clipboardStore, installClipboardCapture, recordOsc52Copy } from "./clipboardStore";

function reset(): void {
  clipboardStore.clear();
}

beforeEach(() => {
  reset();
});

afterEach(() => {
  reset();
  vi.unstubAllGlobals();
});

describe("clipboardStore", () => {
  it("recordOsc52Copy adds a new entry tagged with its source", () => {
    recordOsc52Copy("from the shell");
    const snap = clipboardStore.getSnapshot();
    expect(snap).toHaveLength(1);
    expect(snap[0]).toMatchObject({ text: "from the shell", source: "osc52" });
  });

  it("newest entry comes first", () => {
    recordOsc52Copy("first");
    recordOsc52Copy("second");
    expect(clipboardStore.getSnapshot().map((e) => e.text)).toEqual(["second", "first"]);
  });

  it("ignores empty text", () => {
    recordOsc52Copy("");
    expect(clipboardStore.getSnapshot()).toHaveLength(0);
  });

  it("does not duplicate when the same text is copied again immediately", () => {
    recordOsc52Copy("same");
    recordOsc52Copy("same");
    expect(clipboardStore.getSnapshot()).toHaveLength(1);
  });

  it("allows the same text again once something else was copied in between", () => {
    recordOsc52Copy("a");
    recordOsc52Copy("b");
    recordOsc52Copy("a");
    expect(clipboardStore.getSnapshot().map((e) => e.text)).toEqual(["a", "b", "a"]);
  });

  it("caps history at 50 entries, dropping the oldest", () => {
    for (let i = 0; i < 55; i++) recordOsc52Copy(`entry-${i}`);
    const snap = clipboardStore.getSnapshot();
    expect(snap).toHaveLength(50);
    expect(snap[0]?.text).toBe("entry-54");
    expect(snap[49]?.text).toBe("entry-5");
  });

  it("removeEntry deletes only the targeted entry", () => {
    recordOsc52Copy("keep-1");
    recordOsc52Copy("remove-me");
    recordOsc52Copy("keep-2");
    const target = clipboardStore.getSnapshot().find((e) => e.text === "remove-me")!;
    clipboardStore.removeEntry(target.id);
    expect(clipboardStore.getSnapshot().map((e) => e.text)).toEqual(["keep-2", "keep-1"]);
  });

  it("clear empties the whole history", () => {
    recordOsc52Copy("a");
    recordOsc52Copy("b");
    clipboardStore.clear();
    expect(clipboardStore.getSnapshot()).toHaveLength(0);
  });

  it("recopy writes the entry back to the real clipboard and moves it to the front", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    recordOsc52Copy("older");
    recordOsc52Copy("newer");
    const older = clipboardStore.getSnapshot().find((e) => e.text === "older")!;

    await clipboardStore.recopy(older.id);
    expect(writeText).toHaveBeenCalledWith("older");
    expect(clipboardStore.getSnapshot().map((e) => e.text)).toEqual(["older", "newer"]);
  });
});

describe("installClipboardCapture", () => {
  it("captures a real `copy` DOM event's selection into history", () => {
    const div = document.createElement("div");
    div.textContent = "selected text";
    document.body.appendChild(div);
    const range = document.createRange();
    range.selectNodeContents(div);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    const uninstall = installClipboardCapture();
    document.dispatchEvent(new Event("copy", { bubbles: true }));

    expect(clipboardStore.getSnapshot()[0]).toMatchObject({
      text: "selected text",
      source: "copy",
    });

    uninstall();
    document.body.removeChild(div);
    selection.removeAllRanges();
  });

  it("uninstall stops capturing further copy events", () => {
    const uninstall = installClipboardCapture();
    uninstall();
    document.dispatchEvent(new Event("copy", { bubbles: true }));
    expect(clipboardStore.getSnapshot()).toHaveLength(0);
  });
});
