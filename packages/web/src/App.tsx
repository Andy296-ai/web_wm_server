import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import "./App.css";
import { AppContent } from "./apps/AppContent";
import { BOOT_LAUNCHABLE_APP_IDS } from "./apps/registry";
import { Bar } from "./components/Bar";
import { BootScreen } from "./components/BootScreen";
import { Calendar } from "./components/Calendar";
import { ClipboardPanel } from "./components/ClipboardPanel";
import { ContextMenu, type ContextMenuState } from "./components/ContextMenu";
import { Dock } from "./components/Dock";
import { Launcher } from "./components/Launcher";
import { notify } from "./components/notifications";
import { Notifications } from "./components/Notifications";
import { QuickSettings } from "./components/QuickSettings";
import { Wallpaper } from "./components/Wallpaper";
import { Widgets } from "./components/Widgets";
import { Window } from "./components/Window";
import { applyCssVars } from "./config/applyCssVars";
import { configStore } from "./config/configStore";
import { useConfig } from "./config/useConfig";
import { installClipboardCapture } from "./lib/clipboardStore";
import { nextWallpaper } from "./lib/wallpaperActions";
import { installKeybindEngine } from "./wm/keybindEngine";
import { installSessionPersistence, restoreSession } from "./wm/sessionPersistence";
import { WORKSPACE_COUNT, wmStore } from "./wm/store";
import type { AppId } from "./wm/types";
import { useWmState } from "./wm/useWm";

type Phase = "loading" | "login" | "booting" | "desktop" | "poweroff";

function WorkspaceLayers() {
  const wm = useWmState();
  const [outgoing, setOutgoing] = useState<{ ws: number; dir: 1 | -1 } | null>(null);
  const prevWsRef = useRef(wm.activeWs);

  useEffect(() => {
    if (prevWsRef.current === wm.activeWs) return;
    const dir: 1 | -1 = wm.activeWs > prevWsRef.current ? 1 : -1;
    const leaving = prevWsRef.current;
    setOutgoing({ ws: leaving, dir });
    prevWsRef.current = wm.activeWs;
    const t = setTimeout(() => setOutgoing((cur) => (cur?.ws === leaving ? null : cur)), 300);
    return () => clearTimeout(t);
  }, [wm.activeWs]);

  return (
    <div id="workspaces">
      {Array.from({ length: WORKSPACE_COUNT }, (_, i) => {
        const isActive = i === wm.activeWs;
        const isOutgoing = outgoing?.ws === i;
        const className = ["ws", (isActive || isOutgoing) && "on"].filter(Boolean).join(" ");
        const style = isOutgoing
          ? { animation: `wsOut${outgoing!.dir > 0 ? "L" : "R"} var(--anim) var(--ease) forwards` }
          : undefined;
        return (
          <div key={i} className={className} style={style}>
            {Object.values(wm.windows)
              .filter((w) => w.ws === i)
              .map((w) => (
                <Window key={w.id} id={w.id} focused={w.id === wm.focusedId}>
                  <AppContent appId={w.appId} windowId={w.id} />
                </Window>
              ))}
          </div>
        );
      })}
    </div>
  );
}

export function App() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [qsOpen, setQsOpen] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [clipOpen, setClipOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const execRanRef = useRef(false);

  const config = useConfig();
  const wm = useWmState();

  useEffect(() => configStore.subscribe(() => applyCssVars(configStore.getSnapshot().config)), []);

  useEffect(() => {
    fetch("/api/config", { credentials: "include" })
      .then((res) => setPhase(res.ok ? "booting" : "login"))
      .catch(() => setPhase("login"));
  }, []);

  useEffect(() => {
    if (phase !== "booting") return;
    void configStore.fetchConfig().then(() => applyCssVars(configStore.getSnapshot().config));
  }, [phase]);

  async function login(e: FormEvent): Promise<void> {
    e.preventDefault();
    setLoginError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ password }),
    });
    if (res.ok) setPhase("booting");
    else setLoginError("неверный пароль");
  }

  const closeAllOverlays = useCallback(() => {
    setLauncherOpen(false);
    setQsOpen(false);
    setCalOpen(false);
    setClipOpen(false);
    setCtxMenu(null);
  }, []);

  const hasOpenOverlay = useCallback(
    () => launcherOpen || qsOpen || calOpen || clipOpen || ctxMenu !== null,
    [launcherOpen, qsOpen, calOpen, clipOpen, ctxMenu],
  );

  useEffect(() => {
    if (phase !== "desktop") return;
    const uninstallKeybinds = installKeybindEngine({
      toggleLauncher: () => setLauncherOpen((v) => !v),
      closeAllOverlays,
      hasOpenOverlay,
      onExit: () => setPhase("poweroff"),
    });
    const uninstallSession = installSessionPersistence();
    const uninstallClipboard = installClipboardCapture();
    function onResize(): void {
      wmStore.reflow();
    }
    window.addEventListener("resize", onResize);
    return () => {
      uninstallKeybinds();
      uninstallSession();
      uninstallClipboard();
      window.removeEventListener("resize", onResize);
    };
  }, [phase, closeAllOverlays, hasOpenOverlay]);

  useEffect(() => {
    if (phase !== "desktop" || execRanRef.current) return;
    execRanRef.current = true;

    // A saved session (this tab reloaded with windows open) takes over from the normal
    // exec-once boot sequence entirely — restoring "what was open" and ALSO auto-launching
    // exec-once's defaults on top would just duplicate windows.
    if (restoreSession()) return;

    const execs = configStore.getSnapshot().config.execs;
    const toRun = execs.filter((id): id is AppId =>
      (BOOT_LAUNCHABLE_APP_IDS as readonly string[]).includes(id),
    );
    if (toRun.length) toRun.forEach((id) => wmStore.openApp(id));
    else wmStore.openApp("terminal");
    setTimeout(
      () =>
        notify(
          "Добро пожаловать в webOS Tide",
          "SUPER+Space — лаунчер · SUPER+R — конфиг · SUPER+/ — справка",
        ),
      500,
    );
  }, [phase]);

  function onDesktopContextMenu(e: MouseEvent): void {
    e.preventDefault();
    const winEl = (e.target as HTMLElement).closest<HTMLElement>("[data-win-id]");
    const win = winEl?.dataset["winId"] ? wm.windows[winEl.dataset["winId"]] : undefined;

    const items: ContextMenuState["items"] = [
      { label: "Лаунчер", kbd: "SUPER+SPC", run: () => setLauncherOpen(true) },
      { label: "Терминал", kbd: "SUPER+Q", run: () => wmStore.openApp("terminal") },
      { label: "webos.conf", kbd: "SUPER+R", run: () => wmStore.openApp("conf") },
      "sep",
      { label: "Следующие обои", kbd: "SUPER+W", run: nextWallpaper },
      {
        label: "Перезагрузить конфиг",
        kbd: "SUP+SHF+E",
        run: () => {
          void configStore
            .fetchConfig()
            .then(() => notify("Конфигурация", "webos.conf перезагружен"));
        },
      },
    ];
    if (win) {
      items.push("sep");
      items.push({ label: "Закрыть окно", kbd: "SUPER+C", run: () => wmStore.kill(win.id) });
      items.push({
        label: win.floating ? "В тайл" : "В float",
        kbd: "SUPER+V",
        run: () => wmStore.toggleFloat(win.id),
      });
    }
    setCtxMenu({ x: e.clientX, y: e.clientY, items });
  }

  function onDesktopPointerDown(e: PointerEvent): void {
    const target = e.target as HTMLElement;
    if (!target.closest("[data-win-id]") && target.closest("#workspaces, #wallpaper")) {
      wmStore.focus(null);
    }
    if (!target.closest("#qs, [data-qs-btn]")) setQsOpen(false);
    if (!target.closest("#cal, [data-cal-btn]")) setCalOpen(false);
    if (!target.closest("#clip, [data-clip-btn]")) setClipOpen(false);
    if (!target.closest("#ctx")) setCtxMenu(null);
  }

  if (phase === "loading") return null;

  if (phase === "login") {
    return (
      <div id="login">
        <form onSubmit={login}>
          <input
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="пароль"
          />
          <button type="submit" className="btn acc">
            Войти
          </button>
          {loginError && <span className="err">{loginError}</span>}
        </form>
      </div>
    );
  }

  if (phase === "poweroff") {
    return (
      <div id="poweroff">
        <h2>Сеанс завершён</h2>
        <p>Можно закрыть вкладку — или вернуться.</p>
        <button className="btn acc" onClick={() => location.reload()}>
          ⏻ включить снова
        </button>
      </div>
    );
  }

  if (phase === "booting") {
    return <BootScreen config={config} onDone={() => setPhase("desktop")} />;
  }

  return (
    <div onContextMenu={onDesktopContextMenu} onPointerDown={onDesktopPointerDown}>
      <Wallpaper />
      <Widgets />
      <Bar
        onToggleQuickSettings={() => setQsOpen((v) => !v)}
        onToggleCalendar={() => setCalOpen((v) => !v)}
        onToggleClipboard={() => setClipOpen((v) => !v)}
      />
      <WorkspaceLayers />
      <Dock />
      {launcherOpen && <Launcher onClose={() => setLauncherOpen(false)} />}
      {qsOpen && (
        <QuickSettings
          onOpenConf={() => {
            setQsOpen(false);
            wmStore.openApp("conf");
          }}
          onOpenSettings={() => {
            setQsOpen(false);
            wmStore.openApp("settings");
          }}
        />
      )}
      {calOpen && <Calendar />}
      {clipOpen && <ClipboardPanel />}
      {ctxMenu && <ContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />}
      <Notifications />
    </div>
  );
}
