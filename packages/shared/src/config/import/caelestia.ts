import type { Bind } from "../types.js";
import { substituteVariables } from "../parser.js";

/**
 * Imports a Caelestia/Hyprland dotfile tree (multi-file `source =`, `$var` interpolation,
 * `bind`/`bindr`/`bindl`/.../`bindin`/`bindri` variants, `submap`, `global`, XF86 media keys,
 * `mouse:*` drag binds) into a single, valid webos.conf. This is a best-effort translator, not
 * a faithful re-implementation of Hyprland's dispatcher set — anything webos.conf's WM engine
 * has no equivalent for (see docs/decisions.md) is dropped with a warning rather than guessed
 * at.
 */

export interface CaelestiaWarning {
  /** Absolute path of the source file the dropped line came from. */
  file: string;
  /** 1-indexed line number within that file. */
  line: number;
  /** The raw source line (pre-substitution), for a human to recognize what was skipped. */
  raw: string;
  reason: string;
}

export interface CaelestiaImportResult {
  /** A valid webos.conf — parses with `parseConf` producing zero errors. */
  text: string;
  /** `:root { --name: #rrggbb; ... }` — the source scheme's palette, as a standalone,
   * optional CSS layer. Never referenced by `text` itself. */
  css: string;
  warnings: CaelestiaWarning[];
}

export interface CaelestiaImportOptions {
  /** Reads a file's contents as UTF-8 text. Injected (rather than calling `node:fs` directly)
   * so the core algorithm stays a pure function of its inputs — the CLI supplies
   * `fs.readFileSync`-backed reads, tests supply an in-memory fixture map. */
  readFile: (absolutePath: string) => string;
  /** Directory `~` expands to for `source =` paths. */
  homeDir: string;
}

// ---- path helpers (deliberately not `node:path` — this module stays platform-agnostic like
// the rest of packages/shared; the CLI is the only place that needs real fs/path) ----

function expandTilde(raw: string, homeDir: string): string {
  const p = raw.trim();
  if (p === "~") return homeDir;
  if (p.startsWith("~/")) return homeDir + "/" + p.slice(2);
  return p;
}

function dirnameOf(absPath: string): string {
  const idx = absPath.lastIndexOf("/");
  return idx <= 0 ? "/" : absPath.slice(0, idx);
}

function resolvePath(raw: string, baseDir: string, homeDir: string): string {
  const expanded = expandTilde(raw, homeDir);
  const joined = expanded.startsWith("/") ? expanded : `${baseDir}/${expanded}`;
  return joined.replace(/\/+/g, "/");
}

// ---- source-file walking + variable collection ----

const VARIABLE_RE = /^\s*\$([\w-]+)\s*=\s*(.+?)\s*$/;
const SOURCE_RE = /^\s*source\s*=\s*(.+?)\s*$/;

/** Strips a trailing `# comment`, only when the `#` starts the line or follows whitespace —
 * same rule as webos.conf's own parser (a bare `#` inside a value, e.g. a hex color, isn't a
 * comment marker). */
function stripComment(line: string): string {
  const idx = line.search(/(^|\s)#/);
  return idx >= 0 ? line.slice(0, idx) : line;
}

interface WalkedFile {
  path: string;
  /** Comment-stripped, but otherwise still raw (unsubstituted) — bind/exec lines are
   * substituted lazily, once the full variable table is known. */
  lines: string[];
}

interface WalkResult {
  files: WalkedFile[];
  vars: Record<string, string>;
}

/**
 * Depth-first walk of `source =` references starting at `entryPath`, collecting every `$var`
 * definition into one flat table as it goes. A variable's value is substituted against the
 * table immediately when it's defined (not deferred) — real configs chain variables
 * (`$hl = $hypr/hyprland`), and `source` paths need a fully-resolved value to walk into next.
 * Bind/exec-once lines are handled separately, once this whole walk is done, against the final
 * table — they may reference variables defined in files sourced later than they appear in.
 */
function walk(entryPath: string, options: CaelestiaImportOptions): WalkResult {
  const vars: Record<string, string> = {};
  const files: WalkedFile[] = [];
  const visited = new Set<string>();

  function visit(absPath: string): void {
    if (visited.has(absPath)) return;
    visited.add(absPath);

    let raw: string;
    try {
      raw = options.readFile(absPath);
    } catch {
      // A dangling `source =` (file moved/deleted) shouldn't abort the whole import — the
      // caller finds out via warnings once bind lines further down fail to resolve, and via
      // its own stderr reporting if it chooses to log the readFile failure itself.
      return;
    }

    const lines = raw.split("\n").map(stripComment);
    files.push({ path: absPath, lines });

    const baseDir = dirnameOf(absPath);
    for (const line of lines) {
      const varMatch = line.match(VARIABLE_RE);
      if (varMatch) {
        const [, name, rawValue] = varMatch as unknown as [string, string, string];
        vars[name] = substituteVariables(rawValue, vars);
        continue;
      }
      const sourceMatch = line.match(SOURCE_RE);
      if (sourceMatch) {
        const rawPath = substituteVariables(sourceMatch[1] as string, vars);
        visit(resolvePath(rawPath, baseDir, options.homeDir));
      }
    }
  }

  visit(entryPath);
  return { files, vars };
}

// ---- general.layout: the one mapped field that isn't variable-driven ----

/** Scans for a top-level `general { ... layout = X ... }` block (brace-depth tracked so a
 * `layout` key inside some other nested block isn't mistaken for it) and returns `X` if found. */
function extractGeneralLayout(lines: string[]): string | null {
  let inGeneral = false;
  let depth = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (!inGeneral) {
      if (line === "general {") {
        inGeneral = true;
        depth = 1;
      }
      continue;
    }
    if (line.endsWith("{")) {
      depth++;
      continue;
    }
    if (line === "}") {
      depth--;
      if (depth === 0) inGeneral = false;
      continue;
    }
    if (depth === 1) {
      const eq = line.indexOf("=");
      if (eq >= 0 && line.slice(0, eq).trim() === "layout") {
        return line.slice(eq + 1).trim();
      }
    }
  }
  return null;
}

// ---- Hyprland mods parsing (differs from webos.conf's own space-only parseBind) ----

interface Mods {
  s: boolean;
  c: boolean;
  a: boolean;
  h: boolean;
}

/** Hyprland accepts both `Ctrl+Super+Alt` and `Ctrl Super Alt` in the wild (this project's own
 * real dotfiles use both, inconsistently) — split on runs of `+` or whitespace. */
function parseHyprMods(raw: string): Mods {
  const mods: Mods = { s: false, c: false, a: false, h: false };
  for (const tok of raw.split(/[+\s]+/).filter(Boolean)) {
    const m = tok.toUpperCase();
    if (m === "SUPER" || m === "MOD4") mods.s = true;
    else if (m === "CTRL" || m === "CONTROL") mods.c = true;
    else if (m === "ALT" || m === "MOD1") mods.a = true;
    else if (m === "SHIFT") mods.h = true;
  }
  return mods;
}

const UNSUPPORTED_KEY_RE = /^(XF86|mouse[:_]|Super_[LR]$|catchall$)/i;

function normalizeKey(raw: string): string {
  let key = raw.trim();
  if (key === "Return" || key === "Enter") key = "Enter";
  if (key.toLowerCase() === "space") key = "Space";
  return key.toUpperCase();
}

/** webos.conf's `workspace`/`movetoworkspace` args are absolute 1-10 (`0` meaning 10, matching
 * the WM's own `wsIdx`) — Hyprland also allows relative (`+1`/`-1`) and special-workspace args,
 * neither of which the WM engine understands. */
function isPlainWorkspaceArg(arg: string): boolean {
  return /^([1-9]|10|0)$/.test(arg.trim());
}

/**
 * `resizeactive`'s arg is a pixel delta (`"30 0"`, `"-30 0"`, `"0 -30"`, ...), not a direction —
 * webos.conf's `resize` action takes `l|r|u|d`. Picks the axis with the larger magnitude and
 * its sign; returns null for anything that doesn't cleanly resolve to one dominant direction
 * (e.g. `"exact 55% 70%"`, diagonal deltas). See docs/decisions.md.
 */
function pixelDeltaToDirection(arg: string): "l" | "r" | "u" | "d" | null {
  const parts = arg.trim().split(/\s+/);
  if (parts.length !== 2) return null;
  const dx = Number(parts[0]);
  const dy = Number(parts[1]);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (dx === 0 && dy === 0) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? "r" : "l";
  return dy > 0 ? "d" : "u";
}

type TideAppId = "terminal" | "editor" | "files";

/** `exec` binds launch a raw shell command (`"app2unit -- foot"`, `"foot --app-id footFloat"`,
 * bare `"foot"`) — recognized by scanning its whitespace-separated tokens for one that equals a
 * known app's resolved launch command, not by requiring the exec to literally still contain a
 * `$var` reference (substitution has already happened by this point either way). */
function matchAppCommand(
  execArg: string,
  appCommands: Record<string, TideAppId>,
): TideAppId | null {
  for (const token of execArg.trim().split(/\s+/)) {
    const appId = appCommands[token];
    if (appId) return appId;
  }
  return null;
}

interface BindMapResult {
  bind: Bind | null;
  reason: string | null;
}

/** Maps one already-substituted, comma-split Hyprland bind to a webos.conf `Bind`, or a reason
 * it can't be. `hasDescription` accounts for the `d` flag (`bindd*`) inserting an extra
 * free-text field between KEY and DISPATCHER. */
function mapBindFields(
  mods: Mods,
  key: string,
  dispatcher: string,
  arg: string,
  appCommands: Record<string, TideAppId>,
): BindMapResult {
  const d = dispatcher.toLowerCase();

  if (d === "exec") {
    const appId = matchAppCommand(arg, appCommands);
    if (!appId) return { bind: null, reason: `неизвестная exec-цель: "${arg}"` };
    return { bind: { ...mods, key, action: "exec", arg: appId }, reason: null };
  }
  if (d === "killactive")
    return { bind: { ...mods, key, action: "killactive", arg: "" }, reason: null };
  if (d === "togglefloating")
    return { bind: { ...mods, key, action: "togglefloating", arg: "" }, reason: null };
  if (d === "fullscreen")
    return { bind: { ...mods, key, action: "fullscreen", arg: "" }, reason: null };
  if (d === "workspace") {
    if (!isPlainWorkspaceArg(arg))
      return { bind: null, reason: `workspace: не абсолютный номер (${arg})` };
    return { bind: { ...mods, key, action: "workspace", arg }, reason: null };
  }
  if (d === "movetoworkspace") {
    if (!isPlainWorkspaceArg(arg))
      return { bind: null, reason: `movetoworkspace: не абсолютный номер (${arg})` };
    return { bind: { ...mods, key, action: "movetoworkspace", arg }, reason: null };
  }
  if (d === "movefocus") {
    if (!/^[lrud]$/i.test(arg))
      return { bind: null, reason: `movefocus: неизвестное направление (${arg})` };
    return { bind: { ...mods, key, action: "focus", arg: arg.toLowerCase() }, reason: null };
  }
  if (d === "swapwindow") {
    if (!/^[lrud]$/i.test(arg))
      return { bind: null, reason: `swapwindow: неизвестное направление (${arg})` };
    return { bind: { ...mods, key, action: "swap", arg: arg.toLowerCase() }, reason: null };
  }
  if (d === "resizeactive") {
    const dir = pixelDeltaToDirection(arg);
    if (!dir)
      return { bind: null, reason: `resizeactive: не удалось определить направление из "${arg}"` };
    return { bind: { ...mods, key, action: "resize", arg: dir }, reason: null };
  }
  if (d === "launcher" || d === "launcher-toggle.fish" || d === "caelestia:launcher") {
    return { bind: { ...mods, key, action: "launcher", arg: "" }, reason: null };
  }
  if (d === "reload") return { bind: { ...mods, key, action: "reload", arg: "" }, reason: null };
  if (d === "exit") return { bind: { ...mods, key, action: "exit", arg: "" }, reason: null };

  return { bind: null, reason: `неизвестный диспетчер: ${dispatcher}` };
}

/** Real Hyprland bind-flag letters (release/locked/repeat/ignore-mods/non-consuming/mouse/
 * description/transparent). Used to tell an actual `bindde`/`bindin`/... variant apart from an
 * unrelated `key = value` line that merely happens to start with "bind" (e.g. some hypothetical
 * `bindsomething`), so that line is left alone instead of misparsed as a bind. */
const KNOWN_BIND_FLAGS = new Set("rilendmt".split(""));

/** Parses one `bind*` line's LHS (`bindde`, `bindin`, `bindm`, ...) into its flag letters, or
 * null if the suffix after "bind" isn't made up of known flag letters. */
function bindFlags(lhs: string): string | null {
  const suffix = lhs.trim().toLowerCase().replace(/^bind/, "");
  return [...suffix].every((c) => KNOWN_BIND_FLAGS.has(c)) ? suffix : null;
}

function parseBindLine(
  substituted: string,
  flags: string,
  appCommands: Record<string, TideAppId>,
): BindMapResult {
  if (flags.includes("m")) {
    return { bind: null, reason: "bindm: мышиный drag-бинд, нет эквивалента в keybind-модели" };
  }

  const parts = substituted.split(",").map((s) => s.trim());
  const hasDescription = flags.includes("d");
  const minParts = hasDescription ? 4 : 3;
  if (parts.length < minParts) {
    return { bind: null, reason: "не хватает полей после подстановки переменных" };
  }

  const modsRaw = parts[0] as string;
  const keyRaw = parts[1] as string;
  const dispatcher = (hasDescription ? parts[3] : parts[2]) as string;
  const arg = (hasDescription ? parts.slice(4) : parts.slice(3)).join(",").trim();

  if (!keyRaw || UNSUPPORTED_KEY_RE.test(keyRaw)) {
    return { bind: null, reason: `неподдерживаемая клавиша: "${keyRaw}"` };
  }

  const mods = parseHyprMods(modsRaw);
  const key = normalizeKey(keyRaw);
  return mapBindFields(mods, key, dispatcher, arg, appCommands);
}

// ---- variable -> WebosConfig field mapping ----

/** webos.conf's own comment-stripping treats a space-then-`#` as a comment marker (see
 * color.ts's doc comment) — writing `accent = #c6c6c6` would have its value truncated to
 * nothing before parseConf even sees it. So bare hex (Caelestia's palette variables, e.g.
 * `c6c6c6`) is wrapped as `rgba(RRGGBBff)` — the canonical, comment-safe form — never `#RRGGBB`.
 * Values already `rgba(...)`-wrapped (`$activeWindowBorderColour` after substitution) pass
 * through untouched. */
function toWebosColor(raw: string): string {
  return /^[0-9a-fA-F]{6}$/.test(raw) ? `rgba(${raw}ff)` : raw;
}

const BARE_HEX_RE = /^[0-9a-fA-F]{6}$/;

function buildCss(vars: Record<string, string>): string {
  const entries = Object.entries(vars).filter(([, v]) => BARE_HEX_RE.test(v));
  const lines = entries.map(([name, value]) => `  --${name}: #${value};`);
  return `:root {\n${lines.join("\n")}\n}\n`;
}

function buildFlatFields(
  vars: Record<string, string>,
  layout: string | null,
): Record<string, string> {
  const flat: Record<string, string> = {};
  const set = (path: string, value: string | undefined): void => {
    if (value !== undefined) flat[path] = value;
  };

  if (layout) set("general:layout", layout.toLowerCase() === "master" ? "master" : "dwindle");
  set("general:gaps_in", vars["windowGapsIn"]);
  set("general:gaps_out", vars["windowGapsOut"]);
  set("general:border_size", vars["windowBorderSize"]);
  set("general:rounding", vars["windowRounding"]);
  if (vars["activeWindowBorderColour"]) {
    set("general:col.active_border", toWebosColor(vars["activeWindowBorderColour"] as string));
  }
  if (vars["inactiveWindowBorderColour"]) {
    set("general:col.inactive_border", toWebosColor(vars["inactiveWindowBorderColour"] as string));
  }
  if (vars["windowOpacity"]) {
    set("decoration:active_opacity", vars["windowOpacity"]);
    set("decoration:inactive_opacity", vars["windowOpacity"]);
  }
  set("decoration:blur:enabled", vars["blurEnabled"]);
  set("decoration:blur:size", vars["blurSize"]);
  if (vars["primary"]) set("misc:accent", toWebosColor(vars["primary"] as string));

  return flat;
}

/** Rendering order for the fields this importer ever sets — also determines the order fields
 * appear within a section (e.g. opacity before the nested `blur { }` block, matching
 * DEFAULT_CONF's own convention). */
const FIELD_ORDER = [
  "general:layout",
  "general:gaps_in",
  "general:gaps_out",
  "general:border_size",
  "general:rounding",
  "general:col.active_border",
  "general:col.inactive_border",
  "decoration:active_opacity",
  "decoration:inactive_opacity",
  "decoration:blur:enabled",
  "decoration:blur:size",
  "misc:accent",
];

interface SectionNode {
  keys: Array<{ key: string; value: string }>;
  children: Map<string, SectionNode>;
}

/** Builds `section { nested { key = value } }` text from flat "a:b:c" paths — colon segments
 * become nested sections the same way webos.conf's own parser flattens them, so e.g.
 * `decoration:active_opacity` and `decoration:blur:size` correctly share one `decoration { }`
 * block with `blur { }` nested inside it, instead of each flat path becoming its own
 * independent top-level block. */
function renderSections(flat: Record<string, string>): string {
  const root: SectionNode = { keys: [], children: new Map() };
  for (const path of FIELD_ORDER) {
    const value = flat[path];
    if (value === undefined) continue;
    const segments = path.split(":");
    const key = segments.pop() as string;
    let node = root;
    for (const seg of segments) {
      let child = node.children.get(seg);
      if (!child) {
        child = { keys: [], children: new Map() };
        node.children.set(seg, child);
      }
      node = child;
    }
    node.keys.push({ key, value });
  }

  function render(node: SectionNode, depth: number): string[] {
    const indent = "    ".repeat(depth);
    const lines: string[] = [];
    for (const { key, value } of node.keys) lines.push(`${indent}${key} = ${value}`);
    for (const [name, child] of node.children) {
      lines.push(`${indent}${name} {`);
      lines.push(...render(child, depth + 1));
      lines.push(`${indent}}`);
    }
    return lines;
  }

  return render(root, 0).join("\n");
}

// ---- entry point ----

export function importCaelestia(
  entryPath: string,
  options: CaelestiaImportOptions,
): CaelestiaImportResult {
  const { files, vars } = walk(entryPath, options);
  const warnings: CaelestiaWarning[] = [];

  let layout: string | null = null;
  for (const file of files) {
    const found = extractGeneralLayout(file.lines);
    if (found) layout = found;
  }

  const appCommands: Record<string, TideAppId> = {};
  if (vars["terminal"]) appCommands[vars["terminal"]] = "terminal";
  if (vars["editor"]) appCommands[vars["editor"]] = "editor";
  if (vars["fileExplorer"]) appCommands[vars["fileExplorer"]] = "files";

  const binds: Bind[] = [];
  for (const file of files) {
    file.lines.forEach((line, idx) => {
      const eq = line.indexOf("=");
      if (eq < 0) return;
      const lhs = line.slice(0, eq).trim();
      if (!lhs.toLowerCase().startsWith("bind")) return;
      const flags = bindFlags(lhs);
      if (flags === null) return;

      const rhs = line.slice(eq + 1).trim();
      const substituted = substituteVariables(rhs, vars);
      const { bind, reason } = parseBindLine(substituted, flags, appCommands);
      if (bind) {
        binds.push(bind);
      } else if (reason) {
        warnings.push({ file: file.path, line: idx + 1, raw: line.trim(), reason });
      }
    });
  }

  const flatFields = buildFlatFields(vars, layout);
  const sections = renderSections(flatFields);
  const bindLines = binds.map(
    (b) =>
      `bind = ${[b.s && "SUPER", b.c && "CTRL", b.a && "ALT", b.h && "SHIFT"].filter(Boolean).join(" ")}, ${b.key}, ${b.action}${b.arg ? `, ${b.arg}` : ""}`,
  );

  const text = [
    "# Imported from Caelestia (~/.config/hypr) — see docs/decisions.md for what did/didn't map.",
    sections,
    bindLines.join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");

  return { text, css: buildCss(vars), warnings };
}
