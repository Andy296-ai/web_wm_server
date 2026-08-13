import { assignMasterRects } from "./master";
import { assignRect, type TreeState } from "./tree";
import type { Rect } from "./types";

export interface LayoutInput {
  layout: "dwindle" | "master";
  tree: TreeState;
  masterOrder: string[];
  masterRatio: number;
  /** Available area, already inset by gaps_out from the viewport. */
  rect: Rect;
  gapsIn: number;
}

/** Computes tiled-window rects for one workspace, dispatching to the dwindle tree or the master
 * order depending on `layout`. Floating/fullscreen windows aren't this function's concern —
 * callers place those directly from `frect`/the viewport. */
export function computeTiledLayout(input: LayoutInput): Map<string, Rect> {
  if (input.layout === "master") {
    return assignMasterRects(input.masterOrder, input.rect, input.gapsIn, input.masterRatio);
  }
  const out = new Map<string, Rect>();
  if (input.tree.root) assignRect(input.tree.root, input.rect, input.gapsIn, out);
  return out;
}
