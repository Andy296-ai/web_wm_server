import type { Bind, ConfigError, ParsedConf } from "./types.js";

/** Strips a trailing `# comment`, but only when the `#` starts the line or follows whitespace. */
function stripComment(line: string): string {
  const idx = line.search(/(^|\s)#/);
  return idx >= 0 ? line.slice(0, idx) : line;
}

const VARIABLE_RE = /^\s*\$([\w-]+)\s*=\s*(.+?)\s*$/;

/** Substitutes `$name` references with their values, longest names first to avoid `$accent`
 * swallowing part of `$accent2`. */
export function substituteVariables(text: string, vars: Record<string, string>): string {
  let out = text;
  for (const name of Object.keys(vars).sort((a, b) => b.length - a.length)) {
    out = out.split("$" + name).join(vars[name] ?? "");
  }
  return out;
}

export function parseBind(value: string, line: number): { bind: Bind | null; error?: ConfigError } {
  const parts = value.split(",").map((s) => s.trim());
  if (parts.length < 3) {
    return {
      bind: null,
      error: { line, message: "bind: ожидалось МОДЫ, КЛАВИША, ДЕЙСТВИЕ[, АРГ]" },
    };
  }
  const [modsRaw, keyRaw, actionRaw, argRaw] = parts as [
    string,
    string,
    string,
    string | undefined,
  ];
  const mods = { s: false, c: false, a: false, h: false };
  for (const m of modsRaw.split(/\s+/).filter(Boolean)) {
    const mod = m.toUpperCase();
    if (mod === "SUPER" || mod === "MOD4") mods.s = true;
    else if (mod === "CTRL" || mod === "CONTROL") mods.c = true;
    else if (mod === "ALT" || mod === "MOD1") mods.a = true;
    else if (mod === "SHIFT") mods.h = true;
  }
  let key = keyRaw;
  if (key === "Return" || key === "Enter") key = "Enter";
  if (key === "space" || key === "Space") key = "Space";
  return {
    bind: {
      ...mods,
      key: key.toUpperCase(),
      action: actionRaw.toLowerCase(),
      arg: argRaw ?? "",
    },
  };
}

/**
 * Parses webos.conf (Hyprland-like syntax): `section { key = value }` with nesting,
 * `$var = value` substitution, `#` comments, `bind = ...` and `exec-once = ...`.
 */
export function parseConf(text: string): ParsedConf {
  const flat: Record<string, string> = {};
  const errors: ConfigError[] = [];
  const binds: Bind[] = [];
  const execs: string[] = [];
  const vars: Record<string, string> = {};

  const rawLines = text.split("\n");
  const stripped = rawLines.map(stripComment);

  const nonVarLines: string[] = [];
  for (const line of stripped) {
    const m = line.match(VARIABLE_RE);
    if (m) {
      const [, name, value] = m as unknown as [string, string, string];
      vars[name] = value;
    } else {
      nonVarLines.push(line);
    }
  }

  const joined = substituteVariables(nonVarLines.join("\n"), vars);
  const lines = joined.split("\n");

  const stack: Array<{ path: string[]; openLine: number }> = [{ path: [], openLine: 0 }];

  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) return;
    const ln = idx + 1;

    if (line.endsWith("{")) {
      const top = stack[stack.length - 1] as { path: string[]; openLine: number };
      const name = line.slice(0, -1).trim();
      stack.push({ path: [...top.path, name].filter(Boolean), openLine: ln });
      return;
    }
    if (line === "}") {
      if (stack.length === 1) {
        errors.push({ line: ln, message: "лишняя закрывающая скобка «}»" });
        return;
      }
      stack.pop();
      return;
    }

    const eq = line.indexOf("=");
    if (eq < 0) {
      errors.push({ line: ln, message: "ожидалось «ключ = значение»" });
      return;
    }
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();

    if (key === "bind") {
      const { bind, error } = parseBind(val, ln);
      if (bind) binds.push(bind);
      if (error) errors.push(error);
      return;
    }
    if (key === "exec-once") {
      execs.push(val);
      return;
    }

    const top = stack[stack.length - 1] as { path: string[]; openLine: number };
    const path = [...top.path, ...key.split(":")].filter(Boolean).join(":");
    flat[path] = val;
  });

  if (stack.length > 1) {
    const unclosed = stack[stack.length - 1] as { path: string[]; openLine: number };
    errors.push({
      line: unclosed.openLine,
      message: `незакрытая секция «${unclosed.path.join(":") || "?"}»`,
    });
  }

  return { flat, errors, binds, execs };
}
