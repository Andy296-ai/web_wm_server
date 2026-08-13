import Hls from "hls.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { mediaUrl, transcodePlaylistUrl } from "../lib/fsApi";
import { getWindowParams } from "./windowParams";

const VIDEO_EXT = new Set(["mp4", "webm", "mkv", "mov", "avi"]);

type PlaybackMode = "native" | "transcoding" | "hls" | "error";

export function MediaPlayer({ windowId }: { windowId: string }) {
  const filePath = getWindowParams(windowId)?.filePath;
  const ext = filePath?.split(".").pop()?.toLowerCase() ?? "";
  const isVideo = VIDEO_EXT.has(ext);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [mode, setMode] = useState<PlaybackMode>("native");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // canPlayType works on a detached element, so this browser-capability check is a pure
  // computation with no need for an effect — it lets an unsupportable browser be reported
  // directly from render instead of an "attempt the fallback, then fail" round trip.
  const hlsCapable = useMemo(() => {
    const probe = document.createElement(isVideo ? "video" : "audio");
    return !!probe.canPlayType("application/vnd.apple.mpegurl") || Hls.isSupported();
  }, [isVideo]);

  // Native playback attempt: if the container/codec isn't supported, the element fires "error"
  // instead of ever starting — switch to the ffmpeg/HLS fallback (TRANSCODE=1) only then, per
  // docs/decisions.md, rather than pre-emptively transcoding everything.
  useEffect(() => {
    const el = isVideo ? videoRef.current : audioRef.current;
    if (!el || mode !== "native" || !filePath) return;
    function onError(): void {
      setMode("transcoding");
    }
    el.addEventListener("error", onError);
    return () => el.removeEventListener("error", onError);
  }, [mode, filePath, isVideo]);

  useEffect(() => {
    const el = isVideo ? videoRef.current : audioRef.current;
    if (!el || mode !== "transcoding" || !filePath || !hlsCapable) return;
    const playlistUrl = transcodePlaylistUrl(filePath);
    let hls: Hls | null = null;
    let cancelled = false;

    if (el.canPlayType("application/vnd.apple.mpegurl")) {
      // Safari plays HLS natively — no hls.js needed.
      el.addEventListener(
        "loadedmetadata",
        () => {
          if (!cancelled) setMode("hls");
        },
        { once: true },
      );
      el.addEventListener(
        "error",
        () => {
          if (!cancelled) {
            setErrorMessage(
              "Транскод недоступен (TRANSCODE выключен на сервере или ffmpeg не найден)",
            );
            setMode("error");
          }
        },
        { once: true },
      );
      el.src = playlistUrl;
    } else {
      hls = new Hls();
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!cancelled) setMode("hls");
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || !data.fatal) return;
        setErrorMessage("Транскод недоступен (TRANSCODE выключен на сервере или ffmpeg не найден)");
        setMode("error");
      });
      hls.loadSource(playlistUrl);
      hls.attachMedia(el);
    }

    return () => {
      cancelled = true;
      hls?.destroy();
    };
  }, [mode, filePath, isVideo, hlsCapable]);

  if (!filePath) return <div className="mediap-error">файл не указан</div>;
  if (mode === "transcoding" && !hlsCapable) {
    return <div className="mediap-error">Браузер не поддерживает воспроизведение HLS</div>;
  }
  if (mode === "error") return <div className="mediap-error">{errorMessage}</div>;

  const src = mode === "native" ? mediaUrl(filePath) : undefined;
  const name = filePath.split("/").pop();

  return (
    <div className="mediap">
      {mode === "transcoding" && <div className="mediap-status">Транскодирование…</div>}
      {isVideo ? (
        <video ref={videoRef} className="mediap-el" src={src} controls autoPlay />
      ) : (
        <div className="mediap-audio">
          <div className="mediap-name">{name}</div>
          <audio ref={audioRef} className="mediap-el" src={src} controls autoPlay />
        </div>
      )}
    </div>
  );
}
