import { createStore } from "./store";

export type ClipboardSource = "copy" | "osc52";

export interface ClipboardEntry {
  id: string;
  text: string;
  source: ClipboardSource;
  ts: number;
}

const MAX_ENTRIES = 50;

const store = createStore<ClipboardEntry[]>([]);

/** Adds a new entry to the front of the history. Empty text is ignored (nothing was actually
 * copied), and a text identical to the current most-recent entry is ignored too — otherwise the
 * native `copy` event and an app's own re-copy of the same value would double up on every use. */
function pushEntry(text: string, source: ClipboardSource): void {
  if (!text) return;
  store.setState((prev) => {
    if (prev[0]?.text === text) return prev;
    const entry: ClipboardEntry = { id: crypto.randomUUID(), text, source, ts: Date.now() };
    return [entry, ...prev].slice(0, MAX_ENTRIES);
  });
}

function removeEntry(id: string): void {
  store.setState((prev) => prev.filter((e) => e.id !== id));
}

function clear(): void {
  store.setState([]);
}

/** Re-copies a past entry to the real clipboard and moves it back to the front of the history
 * (not a fresh duplicate entry — `pushEntry`'s de-dup only catches an immediate repeat of the
 * very last entry, which wouldn't cover re-copying something further back in the list). */
async function recopy(id: string): Promise<void> {
  const entry = store.getSnapshot().find((e) => e.id === id);
  if (!entry) return;
  await navigator.clipboard.writeText(entry.text);
  store.setState((prev) => [{ ...entry, ts: Date.now() }, ...prev.filter((e) => e.id !== id)]);
}

/** Captures the browser's native `copy` event (Ctrl+C / right-click copy / xterm.js selection
 * copy — anything that ends up firing a real DOM `copy` event) into the history. Deliberately
 * does NOT try to read `navigator.clipboard.readText()` on an interval or on focus — that would
 * require a permission prompt for read access and would pick up clipboard content the user never
 * actually copied *from this desktop*, which isn't "history" so much as snooping. Call once at
 * boot; returns an uninstall function (mirrors `installKeybindEngine`/`installSessionPersistence`).
 */
export function installClipboardCapture(): () => void {
  function onCopy(): void {
    const text = window.getSelection()?.toString();
    if (text) pushEntry(text, "copy");
  }
  document.addEventListener("copy", onCopy);
  return () => document.removeEventListener("copy", onCopy);
}

/** Called by Terminal.tsx's OSC 52 handler — a program running in the shell (tmux, vim, a CLI
 * tool) asked to set the system clipboard directly, bypassing any browser selection. */
export function recordOsc52Copy(text: string): void {
  pushEntry(text, "osc52");
}

export const clipboardStore = {
  getSnapshot: store.getSnapshot,
  subscribe: store.subscribe,
  removeEntry,
  clear,
  recopy,
};
