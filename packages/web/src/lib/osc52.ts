/**
 * Parses the payload xterm.js hands an OSC 52 handler (everything after `52;`, e.g. `c;<base64>`)
 * into the decoded clipboard text. Returns `null` for anything that isn't a "set clipboard to
 * this text" request: a malformed payload, or a `?` payload — that's a *query* asking the
 * terminal to report the current clipboard content back to the remote shell, which this terminal
 * deliberately never answers (see docs/decisions.md — letting a remote-controlled process read
 * the browser's real clipboard on demand is a meaningfully different, more sensitive permission
 * than letting it set the clipboard).
 */
export function decodeOsc52Payload(data: string): string | null {
  const sep = data.indexOf(";");
  const b64 = sep === -1 ? data : data.slice(sep + 1);
  if (!b64 || b64 === "?") return null;
  try {
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null; // not valid base64, or not valid UTF-8 once decoded
  }
}
