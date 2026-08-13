import type { Rect } from "./types";

export type SplitDir = "h" | "v";

export interface LeafNode {
  type: "leaf";
  id: string;
  parent: SplitNode | null;
}

export interface SplitNode {
  type: "split";
  dir: SplitDir;
  /** Share of the rect given to `a`, in (0, 1). */
  ratio: number;
  a: TreeNode;
  b: TreeNode;
  parent: SplitNode | null;
}

export type TreeNode = LeafNode | SplitNode;

export interface TreeState {
  root: TreeNode | null;
}

const MIN_RATIO = 0.1;
const MAX_RATIO = 0.9;

/** Side-by-side ('h', dividing width) fits a wide rect; stacked ('v', dividing height) fits a
 * tall one — matches the prototype's aspect-ratio split heuristic. */
export function chooseSplitDir(rect: Rect | undefined): SplitDir {
  if (!rect) return "h";
  return rect.w >= rect.h ? "h" : "v";
}

export function lastLeaf(node: TreeNode): LeafNode {
  return node.type === "leaf" ? node : lastLeaf(node.b);
}

export function findLeaf(node: TreeNode | null, id: string): LeafNode | null {
  if (!node) return null;
  if (node.type === "leaf") return node.id === id ? node : null;
  return findLeaf(node.a, id) ?? findLeaf(node.b, id);
}

export function collectLeafIds(node: TreeNode | null, out: string[] = []): string[] {
  if (!node) return out;
  if (node.type === "leaf") out.push(node.id);
  else {
    collectLeafIds(node.a, out);
    collectLeafIds(node.b, out);
  }
  return out;
}

/**
 * Splits `hostLeaf` (default: the tree's last leaf; the tree becomes just this leaf if it was
 * empty) to make room for a new leaf `id`. Mutates `state.root` in place and returns the new
 * leaf.
 */
export function insertLeaf(
  state: TreeState,
  id: string,
  hostLeaf: LeafNode | null,
  dir: SplitDir,
): LeafNode {
  const leaf: LeafNode = { type: "leaf", id, parent: null };
  if (!state.root) {
    state.root = leaf;
    return leaf;
  }

  const host = hostLeaf ?? lastLeaf(state.root);
  const split: SplitNode = {
    type: "split",
    dir,
    ratio: 0.5,
    a: host,
    b: leaf,
    parent: host.parent,
  };
  leaf.parent = split;
  if (host.parent) {
    if (host.parent.a === host) host.parent.a = split;
    else host.parent.b = split;
  } else {
    state.root = split;
  }
  host.parent = split;
  return leaf;
}

/** Removes `leaf`, collapsing its parent split so the sibling takes its place. Mutates
 * `state.root` in place. */
export function removeLeaf(state: TreeState, leaf: LeafNode): void {
  const parent = leaf.parent;
  if (!parent) {
    if (state.root === leaf) state.root = null;
    return;
  }
  const sibling = parent.a === leaf ? parent.b : parent.a;
  sibling.parent = parent.parent;
  if (parent.parent) {
    if (parent.parent.a === parent) parent.parent.a = sibling;
    else parent.parent.b = sibling;
  } else {
    state.root = sibling;
  }
}

/** Rebuilds a fresh dwindle tree from scratch (always splitting 'h'), e.g. when switching from
 * master back to dwindle layout. */
export function rebuildTree(ids: string[]): TreeState {
  const state: TreeState = { root: null };
  let host: LeafNode | null = null;
  for (const id of ids) {
    host = insertLeaf(state, id, host, "h");
  }
  return state;
}

export type RectMap = Map<string, Rect>;

/** Recursively computes tiled rects for every leaf under `node`, honoring `gap` between
 * siblings. */
export function assignRect(node: TreeNode, rect: Rect, gap: number, out: RectMap): void {
  if (node.type === "leaf") {
    out.set(node.id, rect);
    return;
  }
  if (node.dir === "h") {
    const wa = (rect.w - gap) * node.ratio;
    assignRect(node.a, { x: rect.x, y: rect.y, w: wa, h: rect.h }, gap, out);
    assignRect(
      node.b,
      { x: rect.x + wa + gap, y: rect.y, w: rect.w - wa - gap, h: rect.h },
      gap,
      out,
    );
  } else {
    const ha = (rect.h - gap) * node.ratio;
    assignRect(node.a, { x: rect.x, y: rect.y, w: rect.w, h: ha }, gap, out);
    assignRect(
      node.b,
      { x: rect.x, y: rect.y + ha + gap, w: rect.w, h: rect.h - ha - gap },
      gap,
      out,
    );
  }
}

/** Walks up from `leaf` to the nearest ancestor split along `axis`, for direction-based resize
 * ('h' handles l/r, 'v' handles u/d). */
export function findResizableAncestor(leaf: LeafNode, axis: SplitDir): SplitNode | null {
  let n: SplitNode | null = leaf.parent;
  while (n && n.dir !== axis) n = n.parent;
  return n;
}

export function clampRatio(ratio: number): number {
  return Math.max(MIN_RATIO, Math.min(MAX_RATIO, ratio));
}
