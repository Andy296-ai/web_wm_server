import { useState } from "react";
import { AppearanceControls } from "../components/AppearanceControls";
import { wmStore } from "../wm/store";
import { About } from "./About";
import { AutostartTab } from "./settings/AutostartTab";
import { DefaultAppsTab } from "./settings/DefaultAppsTab";
import { KeybindsTab } from "./settings/KeybindsTab";
import { ScreenTab } from "./settings/ScreenTab";
import { WidgetsTab } from "./settings/WidgetsTab";

const TABS = [
  "Внешний вид",
  "Клавиши",
  "Приложения по умолчанию",
  "Автозапуск",
  "Виджеты",
  "Экран",
  "О системе",
] as const;
type Tab = (typeof TABS)[number];

export function Settings() {
  const [tab, setTab] = useState<Tab>("Внешний вид");

  return (
    <div className="settings">
      <div className="settings-nav">
        {TABS.map((t) => (
          <button key={t} className={tab === t ? "act" : ""} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="settings-content">
        {tab === "Внешний вид" && (
          <div className="s-appearance">
            <AppearanceControls onOpenConf={() => wmStore.openApp("conf")} />
          </div>
        )}
        {tab === "Клавиши" && <KeybindsTab />}
        {tab === "Приложения по умолчанию" && <DefaultAppsTab />}
        {tab === "Автозапуск" && <AutostartTab />}
        {tab === "Виджеты" && <WidgetsTab />}
        {tab === "Экран" && <ScreenTab />}
        {tab === "О системе" && <About />}
      </div>
    </div>
  );
}
