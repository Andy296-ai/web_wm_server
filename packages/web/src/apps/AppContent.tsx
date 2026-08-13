import { TerminalWindow } from "../terminal/Terminal";
import type { AppId } from "../wm/types";
import { About } from "./About";
import { ConfEditor } from "./ConfEditor";
import { FilesPlaceholder } from "./FilesPlaceholder";
import { Notes } from "./Notes";

export function AppContent({ appId, windowId }: { appId: AppId; windowId: string }) {
  switch (appId) {
    case "terminal":
      return <TerminalWindow />;
    case "conf":
      return <ConfEditor windowId={windowId} />;
    case "notes":
      return <Notes />;
    case "about":
      return <About />;
    case "files":
      return <FilesPlaceholder />;
  }
}
