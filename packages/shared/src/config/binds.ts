import type { Bind } from "./types.js";

/**
 * Line-based add/remove for `bind = …`, mirroring `execOnce.ts` — binds are a repeated top-level
 * key too (see `parser.ts`'s `binds` array), so there's no `"section:key"` path for
 * `setConfigValue`. webos.conf itself has no `source=`/include mechanism (unlike the Caelestia
 * dotfiles `import/caelestia.ts` reads), so the Nth `bind = …` line in the text always matches
 * `config.binds[N]` 1:1 — `removeBindAt` relies on exactly that.
 */

const BIND_RE = /^\s*bind\s*=/;

export type BindInput = Pick<Bind, "s" | "c" | "a" | "h" | "key" | "action" | "arg">;

/** Inverse of `parser.ts`'s `parseBind` — "MODS, KEY, ACTION[, ARG]" in the same shape a hand-
 * written `bind = …` line uses (space-separated mods, omitted trailing comma when arg is empty). */
export function serializeBind(bind: BindInput): string {
  const mods: string[] = [];
  if (bind.s) mods.push("SUPER");
  if (bind.c) mods.push("CTRL");
  if (bind.a) mods.push("ALT");
  if (bind.h) mods.push("SHIFT");
  const parts = [mods.join(" "), bind.key, bind.action];
  if (bind.arg) parts.push(bind.arg);
  return `bind = ${parts.join(", ")}`;
}

/** Appends a new bind line right after the last existing one (or at the end of the file, if
 * there are none yet) — keeps binds grouped together instead of scattered. */
export function addBind(text: string, bind: BindInput): string {
  const lines = text.split("\n");
  let lastIdx = -1;
  lines.forEach((line, i) => {
    if (BIND_RE.test(line)) lastIdx = i;
  });

  const newLine = serializeBind(bind);
  if (lastIdx === -1) {
    const trimmed = text.replace(/\n+$/, "");
    return trimmed.length > 0 ? `${trimmed}\n${newLine}\n` : `${newLine}\n`;
  }
  lines.splice(lastIdx + 1, 0, newLine);
  return lines.join("\n");
}

/** Removes the `index`-th `bind = …` line (0-indexed in source order) — the index into
 * `config.binds` this bind came from. No-op if out of range. */
export function removeBindAt(text: string, index: number): string {
  const lines = text.split("\n");
  let seen = -1;
  for (let i = 0; i < lines.length; i++) {
    if (BIND_RE.test(lines[i] as string)) {
      seen++;
      if (seen === index) {
        lines.splice(i, 1);
        return lines.join("\n");
      }
    }
  }
  return text;
}
