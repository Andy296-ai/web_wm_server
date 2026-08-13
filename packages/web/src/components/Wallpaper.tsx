import { useEffect, useRef } from "react";
import { configStore } from "../config/configStore";
import { drawWallpaper } from "../lib/wallpaper";

export function Wallpaper() {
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
