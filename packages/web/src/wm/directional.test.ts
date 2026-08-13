// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { findInDirection, type RectItem } from "./directional";

// Three windows side by side: a | b | c
const rowLayout: RectItem[] = [
  { id: "a", rect: { x: 0, y: 0, w: 100, h: 100 } },
  { id: "b", rect: { x: 100, y: 0, w: 100, h: 100 } },
  { id: "c", rect: { x: 200, y: 0, w: 100, h: 100 } },
];

describe("findInDirection", () => {
  it("finds the neighbor to the right", () => {
    expect(findInDirection(rowLayout, "a", "r")).toBe("b");
    expect(findInDirection(rowLayout, "b", "r")).toBe("c");
  });

  it("finds the neighbor to the left", () => {
    expect(findInDirection(rowLayout, "c", "l")).toBe("b");
    expect(findInDirection(rowLayout, "b", "l")).toBe("a");
  });

  it("returns null when nothing exists in that direction", () => {
    expect(findInDirection(rowLayout, "a", "l")).toBeNull();
    expect(findInDirection(rowLayout, "c", "r")).toBeNull();
    expect(findInDirection(rowLayout, "a", "u")).toBeNull();
    expect(findInDirection(rowLayout, "a", "d")).toBeNull();
  });

  it("returns null when the focused id isn't in the list", () => {
    expect(findInDirection(rowLayout, "nonexistent", "r")).toBeNull();
  });

  it("picks the closest match, not just any match, in a 2x2 grid", () => {
    const grid: RectItem[] = [
      { id: "tl", rect: { x: 0, y: 0, w: 100, h: 100 } },
      { id: "tr", rect: { x: 100, y: 0, w: 100, h: 100 } },
      { id: "bl", rect: { x: 0, y: 100, w: 100, h: 100 } },
      { id: "br", rect: { x: 100, y: 100, w: 100, h: 100 } },
    ];
    expect(findInDirection(grid, "tl", "r")).toBe("tr");
    expect(findInDirection(grid, "tl", "d")).toBe("bl");
    expect(findInDirection(grid, "br", "u")).toBe("tr");
    expect(findInDirection(grid, "br", "l")).toBe("bl");
  });

  it("prefers directly-aligned neighbors over diagonal ones", () => {
    // b is directly below a; c is below-and-right of a. Moving 'd' from a should hit b.
    const items: RectItem[] = [
      { id: "a", rect: { x: 0, y: 0, w: 100, h: 100 } },
      { id: "b", rect: { x: 0, y: 100, w: 100, h: 100 } },
      { id: "c", rect: { x: 80, y: 100, w: 100, h: 100 } },
    ];
    expect(findInDirection(items, "a", "d")).toBe("b");
  });
});
