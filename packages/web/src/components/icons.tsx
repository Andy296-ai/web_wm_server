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

const APP_ICONS: Record<AppId, () => React.JSX.Element> = {
  terminal: TermIcon,
  files: FilesIcon,
  conf: ConfIcon,
  notes: NotesIcon,
  about: InfoIcon,
};

export function AppIcon({ appId }: { appId: AppId }) {
  const Icon = APP_ICONS[appId];
  return <Icon />;
}
