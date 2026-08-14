import type { ReactNode } from "react";
import { AppearanceControls } from "./AppearanceControls";

export interface QuickSettingsProps {
  onOpenConf: () => void;
  onOpenSettings: () => void;
}

/** The bar's compact popover — full functionality lives in AppearanceControls (shared with the
 * Settings app's «Внешний вид» tab, which gives the same controls more room). */
export function QuickSettings({ onOpenConf, onOpenSettings }: QuickSettingsProps): ReactNode {
  return (
    <div id="qs">
      <AppearanceControls onOpenConf={onOpenConf} onOpenSettings={onOpenSettings} />
    </div>
  );
}
