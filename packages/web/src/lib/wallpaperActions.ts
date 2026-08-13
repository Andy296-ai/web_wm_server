import { DEFAULT_WALLPAPERS } from "@webos-tide/shared";
import { notify } from "../components/notifications";
import { configStore } from "../config/configStore";

export function nextWallpaper(): void {
  const current = configStore.getSnapshot().config.misc.wallpaper;
  const next = DEFAULT_WALLPAPERS[
    (DEFAULT_WALLPAPERS.indexOf(current) + 1) % DEFAULT_WALLPAPERS.length
  ] as string;
  void configStore.patchValue("misc:wallpaper", next).then((res) => {
    if (res.ok) notify("Обои", `wallpaper = ${next}`);
  });
}
