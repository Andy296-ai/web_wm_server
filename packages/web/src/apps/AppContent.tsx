import { TerminalWindow } from "../terminal/Terminal";
import type { AppId } from "../wm/types";
import { About } from "./About";
import { ConfEditor } from "./ConfEditor";
import { Editor } from "./Editor";
import { Files } from "./Files";
import { MediaPlayer } from "./MediaPlayer";
import { Notes } from "./Notes";
import { PdfViewer } from "./PdfViewer";
import { PhotoViewer } from "./PhotoViewer";
import { Docker } from "./Docker";
import { Git } from "./Git";
import { Logs } from "./Logs";
import { Settings } from "./Settings";
import { SystemMonitor } from "./SystemMonitor";

export function AppContent({ appId, windowId }: { appId: AppId; windowId: string }) {
  switch (appId) {
    case "terminal":
      return <TerminalWindow windowId={windowId} />;
    case "conf":
      return <ConfEditor windowId={windowId} />;
    case "editor":
      return <Editor />;
    case "files":
      return <Files />;
    case "pdf":
      return <PdfViewer windowId={windowId} />;
    case "media":
      return <MediaPlayer windowId={windowId} />;
    case "photo":
      return <PhotoViewer windowId={windowId} />;
    case "notes":
      return <Notes />;
    case "about":
      return <About />;
    case "settings":
      return <Settings />;
    case "monitor":
      return <SystemMonitor />;
    case "docker":
      return <Docker />;
    case "git":
      return <Git windowId={windowId} />;
    case "logs":
      return <Logs windowId={windowId} />;
  }
}
