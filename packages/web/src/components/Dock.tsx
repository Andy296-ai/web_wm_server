import { APPS } from "../apps/registry";
import { useConfig } from "../config/useConfig";
import { unpinFromDock } from "../wm/dockActions";
import { wmStore } from "../wm/store";
import type { AppId } from "../wm/types";
import { useWmState } from "../wm/useWm";
import { AppIcon } from "./icons";

const KNOWN_APP_IDS = new Set(Object.keys(APPS));

/** Bottom-center pinned-apps dock — click to open/focus, right-click to unpin. Membership lives
 * in `general` config text (`dock:apps`, `dock:enabled`) like everything else, edited via
 * QuickSettings-style `patchValue` calls, not a separate store. */
export function Dock() {
  const config = useConfig();
  const wm = useWmState();

  if (!config.dock.enabled) return null;
  const ids = config.dock.apps.filter((id): id is AppId => KNOWN_APP_IDS.has(id));
  if (ids.length === 0) return null;

  return (
    <div id="dock">
      {ids.map((id) => {
        const occupied = Object.values(wm.windows).some((w) => w.appId === id);
        return (
          <button
            key={id}
            className={"dock-item" + (occupied ? " occ" : "")}
            title={APPS[id].title}
            onClick={() => wmStore.openApp(id)}
            onContextMenu={(e) => {
              e.preventDefault();
              unpinFromDock(id);
            }}
          >
            <AppIcon appId={id} />
          </button>
        );
      })}
    </div>
  );
}
