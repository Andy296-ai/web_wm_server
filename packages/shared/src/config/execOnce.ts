/**
 * Line-based add/remove for `exec-once = …` — unlike every other config field, autostart entries
 * are a repeated top-level key (see `parser.ts`'s `execs` array), so there's no single
 * `"section:key"` path for `setConfigValue` to target. These operate on raw lines instead.
 */

const EXEC_ONCE_RE = /^\s*exec-once\s*=\s*(.*)$/;

/** Same values `parseConf(text).execs` would produce — provided here too so callers that only
 * need the list don't have to import the parser. */
export function listExecOnce(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    const m = EXEC_ONCE_RE.exec(line);
    if (m) out.push((m[1] as string).trim());
  }
  return out;
}

/** Appends a new `exec-once = target` line right after the last existing one (or at the end of
 * the file, if there are none yet) — keeps every autostart entry grouped together instead of
 * scattered wherever the caller happens to insert. */
export function addExecOnce(text: string, target: string): string {
  const lines = text.split("\n");
  let lastIdx = -1;
  lines.forEach((line, i) => {
    if (EXEC_ONCE_RE.test(line)) lastIdx = i;
  });

  const newLine = `exec-once = ${target}`;
  if (lastIdx === -1) {
    const trimmed = text.replace(/\n+$/, "");
    return trimmed.length > 0 ? `${trimmed}\n${newLine}\n` : `${newLine}\n`;
  }
  lines.splice(lastIdx + 1, 0, newLine);
  return lines.join("\n");
}

/** Removes the first `exec-once` line whose value matches `target` exactly. No-op if not found. */
export function removeExecOnce(text: string, target: string): string {
  const lines = text.split("\n");
  const idx = lines.findIndex((line) => EXEC_ONCE_RE.exec(line)?.[1]?.trim() === target);
  if (idx === -1) return text;
  lines.splice(idx, 1);
  return lines.join("\n");
}
