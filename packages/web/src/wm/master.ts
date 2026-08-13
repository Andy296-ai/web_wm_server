import type { Rect } from "./types";

export const DEFAULT_MASTER_RATIO = 0.55;

export function clampMasterRatio(ratio: number): number {
  return Math.max(0.15, Math.min(0.85, ratio));
}

/**
 * Master layout: `ids[0]` (the master) takes the left `masterRatio` share of the width; the
 * rest stack vertically on the right, splitting the remaining height evenly.
 */
export function assignMasterRects(
  ids: string[],
  rect: Rect,
  gap: number,
  masterRatio: number,
): Map<string, Rect> {
  const out = new Map<string, Rect>();
  if (ids.length === 0) return out;

  const [masterId, ...restIds] = ids as [string, ...string[]];
  if (restIds.length === 0) {
    out.set(masterId, rect);
    return out;
  }

  const masterW = (rect.w - gap) * masterRatio;
  out.set(masterId, { x: rect.x, y: rect.y, w: masterW, h: rect.h });

  const each = (rect.h - gap * (restIds.length - 1)) / restIds.length;
  restIds.forEach((id, k) => {
    out.set(id, {
      x: rect.x + masterW + gap,
      y: rect.y + k * (each + gap),
      w: rect.w - masterW - gap,
      h: each,
    });
  });
  return out;
}
