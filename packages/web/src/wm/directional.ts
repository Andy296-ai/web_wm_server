import type { Direction, Rect } from "./types";

export interface RectItem {
  id: string;
  rect: Rect;
}

const DIR_VECTORS: Record<Direction, [number, number]> = {
  l: [-1, 0],
  r: [1, 0],
  u: [0, -1],
  d: [0, 1],
};

function center(rect: Rect): { x: number; y: number } {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

/**
 * Nearest-neighbor search in screen direction `dir` from `focusedId`, among `items`. Candidates
 * behind the focused window (dot product <= 8px) are excluded; among the rest, the one most
 * directly in `dir` (least perpendicular drift) wins. Pass a pre-filtered `items` list (e.g.
 * tiled-only) to constrain the search — this function itself is layout-agnostic.
 */
export function findInDirection(
  items: RectItem[],
  focusedId: string,
  dir: Direction,
): string | null {
  const focused = items.find((i) => i.id === focusedId);
  if (!focused) return null;

  const [vx, vy] = DIR_VECTORS[dir];
  const c = center(focused.rect);
  let best: string | null = null;
  let bestScore = Infinity;

  for (const item of items) {
    if (item.id === focusedId) continue;
    const o = center(item.rect);
    const dx = o.x - c.x;
    const dy = o.y - c.y;
    const p = dx * vx + dy * vy;
    if (p <= 8) continue;
    const score = p + (vx ? Math.abs(dy) : Math.abs(dx)) * 1.8;
    if (score < bestScore) {
      bestScore = score;
      best = item.id;
    }
  }
  return best;
}
