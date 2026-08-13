import type { AppDef, AppId } from "../wm/types";

/**
 * SPEC.md's app list is terminal/files/editor/pdf/media/photo — "conf", "notes" and "about"
 * aren't in it, but the shipped DEFAULT_CONF (ported verbatim from the prototype) binds
 * SUPER+R/N/Slash to exactly these ids. Kept as small, real (not stub) apps so those default
 * hotkeys actually do something instead of silently no-op'ing — see docs/decisions.md. "files"
 * is a placeholder here; its real content (backed by /api/fs) is stage 4 scope.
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
    size: [720, 470],
    keywords: "файлы менеджер проводник",
    singleton: true,
  },
  conf: {
    id: "conf",
    title: "webos.conf",
    size: [760, 520],
    keywords: "конфиг настройки editor hyprland",
    singleton: true,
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
};
