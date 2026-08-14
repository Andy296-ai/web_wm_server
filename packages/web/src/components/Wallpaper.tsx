import { useEffect, useRef } from "react";
import { useConfig } from "../config/useConfig";
import { configStore } from "../config/configStore";
import { mediaUrl } from "../lib/fsApi";
import { drawWallpaper } from "../lib/wallpaper";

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
  const { wallpaperImage, wallpaperFit, wallpaperBlur, wallpaperDim } = config.misc;

  if (wallpaperImage) {
    return (
      <ImageWallpaper
        path={wallpaperImage}
        fit={wallpaperFit}
        blur={wallpaperBlur}
        dim={wallpaperDim}
      />
    );
  }
  return <ProceduralWallpaper />;
}
