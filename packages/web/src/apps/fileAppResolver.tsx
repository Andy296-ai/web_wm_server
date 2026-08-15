import type { FsEntry, WebosConfig } from "@webos-tide/shared";
import { ConfIcon, MediaIcon, PdfIcon, PhotoIcon } from "../components/icons";
import { wmStore } from "../wm/store";
import type { AppId } from "../wm/types";
import { editorStore } from "./editorStore";
import { setWindowParams } from "./windowParams";

/** `config.apps.*` extension lists, as Sets — build once per config change, not once per file
 * row. Shared by Files.tsx's listing and Launcher.tsx's file search results. */
export interface ExtSets {
  pdf: Set<string>;
  audio: Set<string>;
  video: Set<string>;
  image: Set<string>;
}

export function buildExtSets(apps: WebosConfig["apps"]): ExtSets {
  return {
    pdf: new Set(apps.pdfExt),
    audio: new Set(apps.audioExt),
    video: new Set(apps.videoExt),
    image: new Set(apps.imageExt),
  };
}

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i + 1).toLowerCase();
}

export function appForFile(name: string, ext: ExtSets): AppId {
  const e = extOf(name);
  if (ext.pdf.has(e)) return "pdf";
  if (ext.audio.has(e) || ext.video.has(e)) return "media";
  if (ext.image.has(e)) return "photo";
  return "editor"; // best-effort: server rejects binary content with a clear per-tab error
}

export function iconForFile(name: string, ext: ExtSets) {
  const e = extOf(name);
  if (ext.pdf.has(e)) return <PdfIcon />;
  if (ext.audio.has(e) || ext.video.has(e)) return <MediaIcon />;
  if (ext.image.has(e)) return <PhotoIcon />;
  return <ConfIcon />;
}

/** Opens a file entry in whichever app its extension maps to — the same behavior Files.tsx's
 * double-click uses, reused by Launcher.tsx's file search results. */
export function openFsFile(entry: FsEntry, ext: ExtSets): void {
  const appId = appForFile(entry.name, ext);
  if (appId === "editor") {
    void editorStore.openFile(entry.path);
    wmStore.openApp("editor");
  } else {
    const win = wmStore.spawn(appId);
    setWindowParams(win.id, { filePath: entry.path });
  }
}
