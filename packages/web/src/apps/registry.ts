import type { AppDef, AppId } from "../wm/types";

/**
 * SPEC.md's app list is terminal/files/editor/pdf/media/photo — "conf", "notes" and "about"
 * aren't in it, but the shipped DEFAULT_CONF (ported verbatim from the prototype) binds
 * SUPER+R/N/Slash to exactly these ids. Kept as small, real (not stub) apps so those default
 * hotkeys actually do something instead of silently no-op'ing — see docs/decisions.md.
 *
 * "conf" (SUPER+R) stays the dedicated webos.conf editor — validated PUT to /api/config, live
 * config apply. "editor" is the general file-manager-opened CodeMirror editor from SPEC's app
 * list — tabs, saves through /api/fs/write. Two different save contracts, so two app ids.
 */
export const APPS: Record<AppId, AppDef> = {
  terminal: {
    id: "terminal",
    title: "Терминал",
    size: [700, 430],
    keywords: "терминал консоль shell",
    singleton: false,
  },
  files: {
    id: "files",
    title: "Файлы",
    size: [760, 500],
    keywords: "файлы менеджер проводник",
    singleton: true,
  },
  conf: {
    id: "conf",
    title: "webos.conf",
    size: [760, 520],
    keywords: "конфиг настройки hyprland",
    singleton: true,
  },
  editor: {
    id: "editor",
    title: "Редактор",
    size: [780, 540],
    keywords: "редактор editor текст код markdown",
    singleton: true,
  },
  pdf: {
    id: "pdf",
    title: "PDF",
    size: [680, 560],
    keywords: "pdf документ просмотр",
    singleton: false,
  },
  media: {
    id: "media",
    title: "Медиа",
    size: [560, 420],
    keywords: "медиа аудио видео плеер",
    singleton: false,
  },
  photo: {
    id: "photo",
    title: "Фото",
    size: [640, 520],
    keywords: "фото изображение картинка",
    singleton: false,
  },
  notes: {
    id: "notes",
    title: "Заметки",
    size: [620, 440],
    keywords: "заметки текст",
    singleton: true,
  },
  about: {
    id: "about",
    title: "О системе",
    size: [620, 500],
    keywords: "о системе помощь справка keybindings",
    singleton: true,
  },
  settings: {
    id: "settings",
    title: "Настройки",
    size: [820, 560],
    keywords: "настройки settings параметры конфигурация",
    singleton: true,
  },
  monitor: {
    id: "monitor",
    title: "Монитор",
    size: [760, 560],
    keywords: "монитор система процессы cpu память диск сеть top htop",
    singleton: true,
  },
  docker: {
    id: "docker",
    title: "Docker",
    size: [920, 580],
    keywords: "docker контейнеры образы containers images",
    singleton: true,
  },
  git: {
    id: "git",
    title: "Git",
    size: [860, 600],
    keywords: "git коммит commit diff status log push репозиторий",
    // needs a repo path to be useful, like editor/pdf/media/photo — not a singleton, so
    // multiple repos can be watched side by side.
    singleton: false,
  },
  logs: {
    id: "logs",
    title: "Логи",
    size: [820, 600],
    keywords: "логи log tail systemd systemctl журнал юниты",
    // same reasoning as Git — can be pointed at a different file each time.
    singleton: false,
  },
};

/** Apps that make sense standalone at boot (`exec-once = <id>`) — everything except editor/pdf/
 * media/photo, which need a specific file argument Files.tsx's `openApp` supplies and `exec-once`
 * can't. Shared by App.tsx's boot sequence and the Settings app's autostart tab, so both agree on
 * exactly the same set (see docs/decisions.md). */
export const BOOT_LAUNCHABLE_APP_IDS: readonly AppId[] = [
  "terminal",
  "files",
  "conf",
  "notes",
  "about",
  "settings",
  "monitor",
  "docker",
];

/** Type guard against a string coming from somewhere untyped (webos.conf's `execs`, the dock's
 * `dock:apps`, a saved session snapshot in sessionStorage) — the one place that knows the full
 * set of real app ids, so every one of those call sites shares the same check instead of each
 * keeping its own `Set`. */
export function isAppId(id: string): id is AppId {
  return Object.hasOwn(APPS, id);
}
