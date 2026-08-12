function pathsEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

interface SectionSpan {
  openIdx: number;
  closeIdx: number;
}

/** Finds the line range `[openIdx, closeIdx]` of a section at an exact nesting path, tracking
 * `{`/`}` the same way the parser does. Returns null if that exact path isn't a section. */
function findSection(lines: string[], path: string[]): SectionSpan | null {
  const stack: Array<{ path: string[]; startLine: number }> = [{ path: [], startLine: -1 }];
  let result: SectionSpan | null = null;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = (lines[i] as string).trim();
    if (!trimmed) continue;
    const top = stack[stack.length - 1] as { path: string[]; startLine: number };

    if (trimmed.endsWith("{")) {
      const name = trimmed.slice(0, -1).trim();
      stack.push({ path: [...top.path, name].filter(Boolean), startLine: i });
      continue;
    }
    if (trimmed === "}") {
      const closing = stack.pop();
      if (closing && !result && pathsEqual(closing.path, path)) {
        result = { openIdx: closing.startLine, closeIdx: i };
      }
    }
  }
  return result;
}

/** Replaces (or inserts) `key = value` among the direct statement lines of the section body
 * spanning `(openIdx, closeIdx)`, ignoring lines that belong to nested child sections. */
function writeKeyInSectionBody(
  lines: string[],
  span: SectionSpan,
  key: string,
  value: string,
): void {
  let depth = 0;
  for (let i = span.openIdx + 1; i < span.closeIdx; i++) {
    const raw = lines[i] as string;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (depth === 0) {
      if (trimmed.endsWith("{")) {
        depth++;
        continue;
      }
      const eq = trimmed.indexOf("=");
      if (eq >= 0 && trimmed.slice(0, eq).trim() === key) {
        const indent = (raw.match(/^\s*/) as RegExpMatchArray)[0];
        lines[i] = `${indent}${key} = ${value}`;
        return;
      }
      continue;
    }
    if (trimmed.endsWith("{")) depth++;
    else if (trimmed === "}") depth--;
  }
  lines.splice(span.closeIdx, 0, `    ${key} = ${value}`);
}

/** Builds `path[0] { path[1] { ... key = value } }`, indented from `baseIndent`. */
function buildNestedBlock(
  path: string[],
  key: string,
  value: string,
  baseIndent: string,
): string[] {
  if (path.length === 0) return [`${baseIndent}${key} = ${value}`];
  const [head, ...rest] = path as [string, ...string[]];
  const inner = buildNestedBlock(rest, key, value, baseIndent + "    ");
  return [`${baseIndent}${head} {`, ...inner, `${baseIndent}}`];
}

/**
 * Sets a single value at `flatPath` (colon-separated section nesting, e.g.
 * `"decoration:blur:size"`) inside webos.conf `text`, editing the value in place when the key
 * already exists — preserving comments/formatting elsewhere — and creating whatever section
 * nesting is missing otherwise.
 */
export function setConfigValue(text: string, flatPath: string, value: string): string {
  const segments = flatPath.split(":").filter(Boolean);
  const key = segments[segments.length - 1] as string;
  const sectionPath = segments.slice(0, -1);

  const lines = text.split("\n");

  if (sectionPath.length === 0) {
    // Top-level key (outside any section) — not used by webos.conf today, but handled for
    // completeness: replace first top-level match, else append at end of file.
    for (let i = 0; i < lines.length; i++) {
      const trimmed = (lines[i] as string).trim();
      const eq = trimmed.indexOf("=");
      if (eq >= 0 && trimmed.slice(0, eq).trim() === key) {
        lines[i] = `${key} = ${value}`;
        return lines.join("\n");
      }
    }
    lines.push(`${key} = ${value}`);
    return lines.join("\n");
  }

  const exact = findSection(lines, sectionPath);
  if (exact) {
    writeKeyInSectionBody(lines, exact, key, value);
    return lines.join("\n");
  }

  for (let n = sectionPath.length - 1; n >= 0; n--) {
    const prefix = sectionPath.slice(0, n);
    if (n === 0) {
      const block = buildNestedBlock(sectionPath, key, value, "");
      return [...lines, ...block].join("\n");
    }
    const found = findSection(lines, prefix);
    if (found) {
      const block = buildNestedBlock(sectionPath.slice(n), key, value, "    ".repeat(n));
      lines.splice(found.closeIdx, 0, ...block);
      return lines.join("\n");
    }
  }

  return lines.join("\n");
}
