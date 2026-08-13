// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  assignRect,
  chooseSplitDir,
  collectLeafIds,
  findLeaf,
  findResizableAncestor,
  insertLeaf,
  rebuildTree,
  removeLeaf,
  type TreeState,
} from "./tree";

describe("insertLeaf", () => {
  it("becomes the sole root on an empty tree", () => {
    const state: TreeState = { root: null };
    const leaf = insertLeaf(state, "a", null, "h");
    expect(state.root).toBe(leaf);
    expect(collectLeafIds(state.root)).toEqual(["a"]);
  });

  it("splits the last leaf by default when no host is given", () => {
    const state: TreeState = { root: null };
    insertLeaf(state, "a", null, "h");
    insertLeaf(state, "b", null, "h");
    insertLeaf(state, "c", null, "h");
    expect(collectLeafIds(state.root)).toEqual(["a", "b", "c"]);
  });

  it("splits a specific host leaf when given", () => {
    const state: TreeState = { root: null };
    const a = insertLeaf(state, "a", null, "h");
    insertLeaf(state, "b", null, "h");
    insertLeaf(state, "c", a, "v"); // split "a" specifically, not the last leaf "b"
    // host "a" keeps its slot (node.a) in the new split; "c" takes node.b, "b" stays outside
    expect(collectLeafIds(state.root)).toEqual(["a", "c", "b"]);
  });
});

describe("removeLeaf", () => {
  it("empties the tree when removing the sole root", () => {
    const state: TreeState = { root: null };
    const a = insertLeaf(state, "a", null, "h");
    removeLeaf(state, a);
    expect(state.root).toBeNull();
  });

  it("promotes the sibling when removing one of two leaves", () => {
    const state: TreeState = { root: null };
    const a = insertLeaf(state, "a", null, "h");
    insertLeaf(state, "b", null, "h");
    removeLeaf(state, a);
    expect(collectLeafIds(state.root)).toEqual(["b"]);
    expect(state.root?.type).toBe("leaf");
  });

  it("re-parents the sibling correctly out of a deeper split", () => {
    const state: TreeState = { root: null };
    insertLeaf(state, "a", null, "h");
    insertLeaf(state, "b", null, "h");
    const c = insertLeaf(state, "c", null, "h");
    // tree: split(split(a,b), c) — remove c, split(a,b) should become the new root
    removeLeaf(state, c);
    expect(collectLeafIds(state.root)).toEqual(["a", "b"]);
  });

  it("keeps the rest of the tree intact after removing a middle leaf", () => {
    const state: TreeState = { root: null };
    insertLeaf(state, "a", null, "h");
    const b = insertLeaf(state, "b", null, "h");
    insertLeaf(state, "c", null, "h");
    removeLeaf(state, b);
    expect(collectLeafIds(state.root)).toEqual(["a", "c"]);
  });
});

describe("findLeaf", () => {
  it("finds a leaf by id anywhere in the tree", () => {
    const state: TreeState = { root: null };
    insertLeaf(state, "a", null, "h");
    const b = insertLeaf(state, "b", null, "h");
    expect(findLeaf(state.root, "b")).toBe(b);
    expect(findLeaf(state.root, "nonexistent")).toBeNull();
  });
});

describe("assignRect", () => {
  it("splits a wide rect side-by-side for an 'h' split, honoring the gap", () => {
    const state: TreeState = { root: null };
    insertLeaf(state, "a", null, "h");
    insertLeaf(state, "b", null, "h");
    const out = new Map();
    assignRect(state.root!, { x: 0, y: 0, w: 100, h: 50 }, 10, out);
    const a = out.get("a")!;
    const b = out.get("b")!;
    expect(a).toEqual({ x: 0, y: 0, w: 45, h: 50 });
    expect(b).toEqual({ x: 55, y: 0, w: 45, h: 50 });
  });

  it("splits a tall rect top/bottom for a 'v' split", () => {
    const state: TreeState = { root: null };
    const a = insertLeaf(state, "a", null, "h");
    insertLeaf(state, "b", a, "v");
    const out = new Map();
    assignRect(state.root!, { x: 0, y: 0, w: 50, h: 100 }, 10, out);
    // host "a" occupies node.a (top half), new leaf "b" occupies node.b (bottom half)
    expect(out.get("a")).toEqual({ x: 0, y: 0, w: 50, h: 45 });
    expect(out.get("b")).toEqual({ x: 0, y: 55, w: 50, h: 45 });
  });

  it("respects a non-default ratio", () => {
    const state: TreeState = { root: null };
    insertLeaf(state, "a", null, "h");
    insertLeaf(state, "b", null, "h");
    (state.root as { ratio: number }).ratio = 0.75;
    const out = new Map();
    assignRect(state.root!, { x: 0, y: 0, w: 100, h: 50 }, 0, out);
    expect(out.get("a")).toEqual({ x: 0, y: 0, w: 75, h: 50 });
    expect(out.get("b")).toEqual({ x: 75, y: 0, w: 25, h: 50 });
  });

  it("covers every leaf in a deeper tree with no overlaps or gaps beyond the configured gap", () => {
    const state: TreeState = { root: null };
    insertLeaf(state, "a", null, "h");
    insertLeaf(state, "b", null, "h");
    insertLeaf(state, "c", null, "h");
    const out = new Map();
    assignRect(state.root!, { x: 0, y: 0, w: 300, h: 100 }, 0, out);
    expect(out.size).toBe(3);
    const total = [...out.values()].reduce((sum, r) => sum + r.w * r.h, 0);
    expect(total).toBeCloseTo(300 * 100, 5);
  });
});

describe("chooseSplitDir", () => {
  it("picks 'h' for a wide/equal rect and 'v' for a tall one", () => {
    expect(chooseSplitDir({ x: 0, y: 0, w: 100, h: 50 })).toBe("h");
    expect(chooseSplitDir({ x: 0, y: 0, w: 100, h: 100 })).toBe("h");
    expect(chooseSplitDir({ x: 0, y: 0, w: 50, h: 100 })).toBe("v");
  });

  it("defaults to 'h' with no rect yet", () => {
    expect(chooseSplitDir(undefined)).toBe("h");
  });
});

describe("findResizableAncestor", () => {
  it("finds the nearest ancestor split matching the requested axis", () => {
    const state: TreeState = { root: null };
    const a = insertLeaf(state, "a", null, "h"); // root becomes leaf a
    const b = insertLeaf(state, "b", a, "v"); // split(v: b, a)
    const hSplit = findResizableAncestor(b, "h");
    expect(hSplit).toBeNull(); // no 'h' ancestor exists yet
    const vSplit = findResizableAncestor(b, "v");
    expect(vSplit?.dir).toBe("v");
  });
});

describe("rebuildTree", () => {
  it("builds a fresh left-leaning 'h' tree from an id list", () => {
    const state = rebuildTree(["a", "b", "c"]);
    expect(collectLeafIds(state.root)).toEqual(["a", "b", "c"]);
    const out = new Map();
    assignRect(state.root!, { x: 0, y: 0, w: 300, h: 100 }, 0, out);
    expect(out.size).toBe(3);
  });

  it("returns an empty tree for an empty id list", () => {
    const state = rebuildTree([]);
    expect(state.root).toBeNull();
  });
});
