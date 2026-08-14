import { useEffect, useRef, useState } from "react";
import { useConfig } from "../config/useConfig";
import { configStore } from "../config/configStore";
import { listDir, mediaUrl } from "../lib/fsApi";
import { drawWallpaper } from "../lib/wallpaper";

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"]);

/**
 * Rotates through every image in `dir` every `intervalSec` — deliberately client-side only, not
 * written back to webos.conf on each tick (a config write per rotation would spam the file and
 * broadcast a `config:update` to every connected client for no reason). A page reload just picks
 * a fresh starting image from the same directory, which is an acceptable trade for not treating
 * "which wallpaper is showing right now" as persistent state. See docs/decisions.md.
 */
function useSlideshowImage(enabled: boolean, dir: string, intervalSec: number): string | null {
  const [images, setImages] = useState<string[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    // Stale `images`/`index` from a previous enabled period are harmless — the return value
    // below is gated on `enabled && dir` too, so nothing stale is ever visible.
    if (!enabled || !dir) return;
    let cancelled = false;
    void listDir(dir)
      .then((res) => {
        if (cancelled) return;
        const found = res.entries
          .filter((e) => !e.isDir && IMAGE_EXT.has(e.name.split(".").pop()?.toLowerCase() ?? ""))
          .map((e) => e.path);
        setImages(found);
        setIndex(found.length > 0 ? Math.floor(Math.random() * found.length) : 0);
      })
      .catch(() => setImages([]));
    return () => {
      cancelled = true;
    };
  }, [enabled, dir]);

  useEffect(() => {
    if (!enabled || images.length < 2) return;
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % images.length);
    }, intervalSec * 1000);
    return () => clearInterval(timer);
  }, [enabled, images, intervalSec]);

  return enabled && dir ? (images[index] ?? null) : null;
}

/** Raster image mode: a `wallpaper_image` path is set in webos.conf — CSS background-* handles
 * all four fit modes uniformly (a plain <img> can't do "tile" cleanly). Blurring the background
 * div directly would show soft edges at the viewport boundary, so it's scaled up slightly to
 * push the blurred edge off-screen. */
function ImageWallpaper({
  path,
  fit,
  blur,
  dim,
}: {
  path: string;
  fit: "cover" | "contain" | "tile" | "center";
  blur: number;
  dim: number;
}) {
  const backgroundSize = fit === "cover" ? "cover" : fit === "contain" ? "contain" : "auto";
  return (
    <>
      <div
        id="wallpaper"
        style={{
          backgroundImage: `url(${mediaUrl(path)})`,
          backgroundSize,
          backgroundRepeat: fit === "tile" ? "repeat" : "no-repeat",
          backgroundPosition: "center",
          filter: blur > 0 ? `blur(${blur}px)` : undefined,
          transform: blur > 0 ? "scale(1.08)" : undefined,
        }}
      />
      {dim > 0 && <div id="wallpaper-dim" style={{ background: `rgba(0, 0, 0, ${dim})` }} />}
      <div id="grain" />
      <div id="vign" />
    </>
  );
}

function ProceduralWallpaper() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    function resize(): void {
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener("resize", resize);

    let t = 0;
    let raf = 0;
    function loop(): void {
      const config = configStore.getSnapshot().config;
      t += 0.008 * (config.animations.speed / 8 + 0.4);
      if (canvas && ctx) {
        drawWallpaper(
          ctx,
          canvas.width,
          canvas.height,
          config.misc.wallpaper,
          t + 1,
          config.misc.accentRgb,
        );
      }
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      <canvas id="wallpaper" ref={canvasRef} />
      <div id="grain" />
      <div id="vign" />
    </>
  );
}

export function Wallpaper() {
  const config = useConfig();
  const {
    wallpaperImage,
    wallpaperFit,
    wallpaperBlur,
    wallpaperDim,
    slideshowEnabled,
    slideshowDir,
    slideshowIntervalSec,
  } = config.misc;

  const slideshowImage = useSlideshowImage(slideshowEnabled, slideshowDir, slideshowIntervalSec);
  const currentImage = slideshowEnabled ? slideshowImage : wallpaperImage;

  if (currentImage) {
    return (
      <ImageWallpaper
        path={currentImage}
        fit={wallpaperFit}
        blur={wallpaperBlur}
        dim={wallpaperDim}
      />
    );
  }
  return <ProceduralWallpaper />;
}
