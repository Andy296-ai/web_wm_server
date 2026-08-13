import type { Wallpaper } from "@webos-tide/shared";

function mulberry32(seed: number): () => number {
  let a = seed;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

/** Draws one of the five procedural wallpapers into `ctx`. `t` is a time/scale parameter — pass
 * an incrementing value for animation, or a fixed one (e.g. 1.7) for a static preview thumbnail. */
export function drawWallpaper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  name: Wallpaper,
  t: number,
  rgb: readonly [number, number, number],
): void {
  const [r, g, b] = rgb;
  ctx.clearRect(0, 0, w, h);
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, "#0b1317");
  base.addColorStop(1, "#070d10");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  if (name === "waves") {
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      const yb = h * (0.32 + i * 0.15);
      ctx.moveTo(0, h);
      ctx.lineTo(0, yb);
      for (let px = 0; px <= w; px += 6) {
        const y =
          yb +
          Math.sin((px * 0.012) / t + i * 1.7 + t) * 14 * Math.sin(t * 0.4 + i) +
          Math.sin(px * 0.004 + i) * 22;
        ctx.lineTo(px, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = `rgba(${r},${g},${b},${0.05 + i * 0.035})`;
      ctx.fill();
    }
  } else if (name === "grid") {
    const hz = h * 0.62;
    const glow = ctx.createRadialGradient(w / 2, hz, 4, w / 2, hz, w * 0.55);
    glow.addColorStop(0, `rgba(${r},${g},${b},.28)`);
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = `rgba(${r},${g},${b},.25)`;
    ctx.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      const y = hz + Math.pow(i / 14, 1.8) * (h - hz);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let i = -10; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + i * w * 0.015, hz);
      ctx.lineTo(w / 2 + i * w * 0.12, h);
      ctx.stroke();
    }
  } else if (name === "peaks") {
    const rnd = mulberry32(7);
    ctx.fillStyle = `rgba(${r},${g},${b},.9)`;
    ctx.beginPath();
    ctx.arc(w * 0.76, h * 0.24, w * 0.035, 0, 7);
    ctx.fill();
    for (let level = 0; level < 4; level++) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      let y = h * (0.45 + level * 0.13);
      for (let px = 0; px <= w; px += 10) {
        y += (rnd() - 0.5) * 18 * (1 + level * 0.4);
        y = clamp(y, h * (0.35 + level * 0.12), h * (0.6 + level * 0.13));
        ctx.lineTo(px, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = `rgba(${Math.round(r * 0.14 + 8)},${Math.round(g * 0.14 + 12)},${Math.round(b * 0.14 + 14)},${0.55 + level * 0.14})`;
      ctx.fill();
    }
  } else if (name === "dots") {
    const sp = (30 * t) / 1.7;
    for (let px = sp / 2; px < w; px += sp) {
      for (let py = sp / 2; py < h; py += sp) {
        const d = Math.hypot(px - w * 0.6, py - h * 0.35);
        const rr = ((Math.sin(d * 0.014 - t) + 1) * 1.7 * sp) / 30 + 0.4;
        ctx.beginPath();
        ctx.arc(px, py, rr, 0, 7);
        ctx.fillStyle = `rgba(${r},${g},${b},${0.28 - (d / (w + h)) * 0.35})`;
        ctx.fill();
      }
    }
  } else {
    const vg = ctx.createRadialGradient(w / 2, h * 0.35, 10, w / 2, h * 0.35, w * 0.8);
    vg.addColorStop(0, `rgba(${r},${g},${b},.10)`);
    vg.addColorStop(1, "transparent");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }
}
