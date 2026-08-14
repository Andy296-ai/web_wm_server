import { configStore } from "../config/configStore";
import type { AppId } from "./types";

/** Writes `dock:apps` back as one comma-separated PUT — same "read current text, edit, one
 * applyText" shape as every other config-list mutation in this app (execOnce.ts, binds.ts). */
function setDockApps(apps: readonly string[]): void {
  void configStore.patchValue("dock:apps", apps.join(","));
}

export function pinToDock(id: AppId): void {
  const current = configStore.getSnapshot().config.dock.apps;
  if (current.includes(id)) return;
  setDockApps([...current, id]);
}

export function unpinFromDock(id: string): void {
  const current = configStore.getSnapshot().config.dock.apps;
  setDockApps(current.filter((a) => a !== id));
}
