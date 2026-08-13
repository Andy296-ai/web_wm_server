// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { computeTiledLayout } from "./layout";
import { insertLeaf, type TreeState } from "./tree";

describe("computeTiledLayout", () => {
  it("uses the dwindle tree when layout is 'dwindle'", () => {
    const tree: TreeState = { root: null };
    insertLeaf(tree, "a", null, "h");
    insertLeaf(tree, "b", null, "h");
    const out = computeTiledLayout({
      layout: "dwindle",
      tree,
      masterOrder: [],
      masterRatio: 0.55,
      rect: { x: 0, y: 0, w: 100, h: 50 },
      gapsIn: 0,
    });
    expect(out.size).toBe(2);
    expect(out.get("a")).toEqual({ x: 0, y: 0, w: 50, h: 50 });
    expect(out.get("b")).toEqual({ x: 50, y: 0, w: 50, h: 50 });
  });

  it("uses masterOrder when layout is 'master', ignoring the tree", () => {
    const tree: TreeState = { root: null };
    insertLeaf(tree, "irrelevant", null, "h");
    const out = computeTiledLayout({
      layout: "master",
      tree,
      masterOrder: ["a", "b"],
      masterRatio: 0.5,
      rect: { x: 0, y: 0, w: 100, h: 50 },
      gapsIn: 0,
    });
    expect(out.has("irrelevant")).toBe(false);
    expect(out.get("a")).toEqual({ x: 0, y: 0, w: 50, h: 50 });
    expect(out.get("b")).toEqual({ x: 50, y: 0, w: 50, h: 50 });
  });

  it("returns an empty map for an empty workspace in either mode", () => {
    expect(
      computeTiledLayout({
        layout: "dwindle",
        tree: { root: null },
        masterOrder: [],
        masterRatio: 0.55,
        rect: { x: 0, y: 0, w: 100, h: 50 },
        gapsIn: 6,
      }).size,
    ).toBe(0);
    expect(
      computeTiledLayout({
        layout: "master",
        tree: { root: null },
        masterOrder: [],
        masterRatio: 0.55,
        rect: { x: 0, y: 0, w: 100, h: 50 },
        gapsIn: 6,
      }).size,
    ).toBe(0);
  });
});
