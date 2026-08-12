function hexToRgba(hex: string, alphaHex: string | undefined): string {
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const a = parseInt(alphaHex || "ff", 16) / 255;
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

/**
 * Parses a webos.conf color literal into a CSS `rgba(...)` string.
 * Canonical form is `rgba(RRGGBB[AA])` (hex packed inside `rgba(...)`, as used throughout
 * DEFAULT_CONF) — `#RRGGBB` is also recognized, but in practice a value written as
 * `key = #43d9ad` gets truncated by comment-stripping (the space before `#` reads as a
 * comment marker), so `#hex` should be treated as best-effort/undocumented, not canonical.
 */
export function parseColor(raw: string | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim();
  let m: RegExpMatchArray | null;

  if ((m = t.match(/^rgba\(([0-9a-fA-F]{6})([0-9a-fA-F]{2})?\)$/))) {
    return hexToRgba(m[1] as string, m[2]);
  }
  if ((m = t.match(/^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/))) {
    return hexToRgba(m[1] as string, m[2]);
  }
  if ((m = t.match(/^#([0-9a-fA-F]{3})$/))) {
    const doubled = (m[1] as string)
      .split("")
      .map((c) => c + c)
      .join("");
    return hexToRgba(doubled, "ff");
  }
  if (/^rgba?\(/i.test(t)) return t;
  return /^[a-z]{3,20}$/i.test(t) ? t : null;
}

export function colorToRgb(raw: string | undefined): [number, number, number] | null {
  const c = parseColor(raw);
  if (!c) return null;
  const m = c.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export type BorderStyle = { kind: "solid"; color: string } | { kind: "gradient"; css: string };

/** Parses `col.active_border`-style values: one or more colors plus an optional `NNdeg`. */
export function parseBorder(raw: string | undefined): BorderStyle | null {
  if (!raw) return null;
  const tokens = raw.split(/\s+/).filter(Boolean);
  let deg = 90;
  const colors: string[] = [];
  for (const tok of tokens) {
    if (/^-?\d+(\.\d+)?deg$/.test(tok)) {
      deg = parseFloat(tok);
    } else {
      const c = parseColor(tok);
      if (c) colors.push(c);
    }
  }
  if (!colors.length) return null;
  if (colors.length === 1) return { kind: "solid", color: colors[0] as string };
  return { kind: "gradient", css: `linear-gradient(${deg}deg, ${colors.join(", ")})` };
}
