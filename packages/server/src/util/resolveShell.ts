import { execFileSync } from "node:child_process";
import { accessSync, constants } from "node:fs";

function isExecutable(cmd: string): boolean {
  try {
    if (cmd.includes("/")) {
      accessSync(cmd, constants.X_OK);
      return true;
    }
    execFileSync("which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** WEBSOS_SHELL (default "fish"), falling back to "bash" when the candidate isn't on PATH. */
export function resolveShell(envShell: string | undefined): string {
  const candidate = envShell?.trim() || "fish";
  return isExecutable(candidate) ? candidate : "bash";
}
