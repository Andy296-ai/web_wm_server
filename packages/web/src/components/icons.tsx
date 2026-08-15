import type { AppId } from "../wm/types";

export function BrandIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 2l8.7 5v10L12 22 3.3 17V7z" />
      <path d="M7.2 9l1.6 6 3.2-4.4 3.2 4.4 1.6-6" />
    </svg>
  );
}

export function TermIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7">
      <path d="M3 4l4 4-4 4M8.5 12H13" />
    </svg>
  );
}

export function FilesIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M2 4.5h4l1.6 1.8H14v6.2H2z" />
    </svg>
  );
}

export function ConfIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M2 4h8M13 4h1M2 8h3M8 8h6M2 12h9M14 12h0" />
      <circle cx="11" cy="4" r="1.6" />
      <circle cx="6.5" cy="8" r="1.6" />
      <circle cx="12.5" cy="12" r="1.6" />
    </svg>
  );
}

export function NotesIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M3.5 2h9v12h-9zM5.5 5.5h5M5.5 8h5M5.5 10.5h3" />
    </svg>
  );
}

export function InfoIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <circle cx="8" cy="8" r="6" />
      <path d="M8 7.5v3.5M8 5h.01" />
    </svg>
  );
}

export function EditorIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M11 2l3 3-8 8-3.5 1 1-3.5z" />
    </svg>
  );
}

export function PdfIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M4 1.5h5.5L13 5v9.5H4z" />
      <path d="M9.5 1.5V5H13" />
    </svg>
  );
}

export function MediaIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M6 12.5V3.5l7-1.5v8.5" />
      <circle cx="4.5" cy="12.5" r="1.8" />
      <circle cx="11.5" cy="10.5" r="1.8" />
    </svg>
  );
}

export function PhotoIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="2" y="2.5" width="12" height="11" rx="1.3" />
      <circle cx="6" cy="6.5" r="1.3" />
      <path d="M2.5 12.5l4-4 2.5 2.5 2-2 2.5 2.5" />
    </svg>
  );
}

export function SettingsIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <circle cx="8" cy="8" r="2.1" />
      <path d="M8 1.6v1.7M8 12.7v1.7M14.4 8h-1.7M3.3 8H1.6M12.5 3.5l-1.2 1.2M4.7 11.3l-1.2 1.2M12.5 12.5l-1.2-1.2M4.7 4.7 3.5 3.5" />
    </svg>
  );
}

export function MonitorIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M1.5 9.5l2.5-4 2 5.5 2-8 2 6.5 1.5-3h2.5" />
    </svg>
  );
}

export function DockerIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <rect x="1" y="7" width="2.4" height="2.4" />
      <rect x="4" y="7" width="2.4" height="2.4" />
      <rect x="7" y="7" width="2.4" height="2.4" />
      <rect x="4" y="4" width="2.4" height="2.4" />
      <rect x="7" y="4" width="2.4" height="2.4" />
      <rect x="7" y="1" width="2.4" height="2.4" />
      <path d="M0.5 9.8c1 3 3.5 4.2 6.5 4.2 4 0 6.7-2 7.7-5.4-.6.2-1.4.3-2 .1-.3-1-1.2-1.6-1.2-1.6s-1 .8-.7 2c-.3.2-1 .4-1.8.4H1.2" />
    </svg>
  );
}

export function GitIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <circle cx="4.5" cy="4" r="1.6" />
      <circle cx="4.5" cy="12" r="1.6" />
      <circle cx="11.5" cy="8" r="1.6" />
      <path d="M4.5 5.6V10.4M4.5 5.6c0 2.4 1.8 2.4 5.5 2.4" />
    </svg>
  );
}

export function LogsIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <rect x="2" y="2" width="12" height="12" rx="1.4" />
      <path d="M4.5 5.5h7M4.5 8h5M4.5 10.5h6" />
    </svg>
  );
}

export function ClipboardIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <rect x="3.5" y="3" width="9" height="11.5" rx="1.2" />
      <path d="M6 3V2.2A1.2 1.2 0 0 1 7.2 1h1.6A1.2 1.2 0 0 1 10 2.2V3" />
      <path d="M6 8h4M6 10.5h4M6 5.5h2" />
    </svg>
  );
}

const APP_ICONS: Record<AppId, () => React.JSX.Element> = {
  terminal: TermIcon,
  files: FilesIcon,
  conf: ConfIcon,
  notes: NotesIcon,
  about: InfoIcon,
  settings: SettingsIcon,
  monitor: MonitorIcon,
  docker: DockerIcon,
  git: GitIcon,
  logs: LogsIcon,
  editor: EditorIcon,
  pdf: PdfIcon,
  media: MediaIcon,
  photo: PhotoIcon,
};

export function AppIcon({ appId }: { appId: AppId }) {
  const Icon = APP_ICONS[appId];
  return <Icon />;
}
