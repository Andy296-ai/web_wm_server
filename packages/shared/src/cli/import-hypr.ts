#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { importCaelestia } from "../config/import/caelestia.js";
import { parseConf } from "../config/parser.js";

/**
 * `pnpm import:hypr` — one-shot translation of a Caelestia/Hyprland dotfile tree into
 * webos.conf. Thin CLI wrapper around `importCaelestia`: real `fs` reads, writes the result
 * (and a sibling palette CSS layer) to disk, reports warnings/summary. See docs/decisions.md
 * for the mapping decisions themselves — this file is just I/O plumbing.
 */

function printHelp(): void {
  process.stdout.write(
    `Использование: pnpm import:hypr [--src <dir>] [--out <file>] [--force]

  --src <dir>   Корень дерева Hyprland-конфига (точка входа — <dir>/hyprland.conf).
                Дефолт: $HYPR_SRC или ~/.config/hypr
  --out <file>  Куда писать итоговый webos.conf. Дефолт: $WEBSOS_CONF или
                ~/.config/webos/webos.conf. CSS-палитра пишется рядом,
                webos-palette.css в той же директории.
  --force       Перезаписать --out, если файл уже существует.
  --help        Эта справка.
`,
  );
}

function readFileOrThrow(absPath: string): string {
  return readFileSync(absPath, "utf8");
}

function main(): void {
  const { values } = parseArgs({
    options: {
      src: { type: "string" },
      out: { type: "string" },
      force: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });

  if (values.help) {
    printHelp();
    return;
  }

  const homeDir = os.homedir();
  const srcDir = values.src ?? process.env["HYPR_SRC"] ?? path.join(homeDir, ".config", "hypr");
  const outPath =
    values.out ??
    process.env["WEBSOS_CONF"] ??
    path.join(homeDir, ".config", "webos", "webos.conf");
  const cssPath = path.join(path.dirname(outPath), "webos-palette.css");
  const entryPath = path.join(srcDir, "hyprland.conf");

  if (!existsSync(entryPath)) {
    process.stderr.write(`Не найден ${entryPath} — проверьте --src/$HYPR_SRC.\n`);
    process.exitCode = 1;
    return;
  }

  if (existsSync(outPath) && !values.force) {
    process.stderr.write(
      `${outPath} уже существует — ничего не перезаписано. Передайте --force, чтобы заменить.\n`,
    );
    process.exitCode = 1;
    return;
  }

  const result = importCaelestia(entryPath, { readFile: readFileOrThrow, homeDir });

  // Defensive self-check, not just faith in the importer's own guarantee — see
  // docs/decisions.md and caelestia.test.ts for where that guarantee is actually enforced.
  const check = parseConf(result.text);
  if (check.errors.length > 0) {
    process.stderr.write("Импортёр сгенерировал невалидный webos.conf (это баг):\n");
    for (const err of check.errors) process.stderr.write(`  строка ${err.line}: ${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, result.text, "utf8");
  writeFileSync(cssPath, result.css, "utf8");

  if (result.warnings.length > 0) {
    process.stderr.write(`Пропущено строк (не переносится): ${result.warnings.length}\n`);
    for (const w of result.warnings) {
      const rel = path.relative(srcDir, w.file);
      process.stderr.write(`  ${rel}:${w.line}: ${w.reason}\n    ${w.raw}\n`);
    }
    process.stderr.write("\n");
  }

  const { binds } = parseConf(result.text);
  const mappedFields = Object.keys(check.flat);

  process.stdout.write(`Импорт завершён.\n\n`);
  process.stdout.write(`  Источник:        ${entryPath}\n`);
  process.stdout.write(`  webos.conf:      ${outPath}\n`);
  process.stdout.write(`  CSS-палитра:     ${cssPath}\n\n`);
  process.stdout.write(`  Смапплено полей general/decoration/misc: ${mappedFields.length}\n`);
  if (mappedFields.length > 0) process.stdout.write(`    ${mappedFields.join(", ")}\n`);
  process.stdout.write(`  Смапплено биндов: ${binds.length}\n`);
  process.stdout.write(`  Пропущено биндов: ${result.warnings.length}\n`);
  if (result.warnings.length > 0) {
    process.stdout.write(`  (подробности и причины — в stderr выше)\n`);
  }
}

main();
