import { mediaUrl } from "../lib/fsApi";
import { getWindowParams } from "./windowParams";

const VIDEO_EXT = new Set(["mp4", "webm", "mkv", "mov", "avi"]);

export function MediaPlayer({ windowId }: { windowId: string }) {
  const filePath = getWindowParams(windowId)?.filePath;
  if (!filePath) return <div className="mediap-error">файл не указан</div>;

  const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
  const isVideo = VIDEO_EXT.has(ext);
  const src = mediaUrl(filePath);
  const name = filePath.split("/").pop();

  return (
    <div className="mediap">
      {isVideo ? (
        <video className="mediap-el" src={src} controls autoPlay />
      ) : (
        <div className="mediap-audio">
          <div className="mediap-name">{name}</div>
          <audio className="mediap-el" src={src} controls autoPlay />
        </div>
      )}
    </div>
  );
}
