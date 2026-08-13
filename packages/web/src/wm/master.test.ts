// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { assignMasterRects } from "./master";

describe("assignMasterRects", () => {
  it("returns nothing for an empty id list", () => {
    expect(assignMasterRects([], { x: 0, y: 0, w: 100, h: 100 }, 0, 0.55).size).toBe(0);
  });

  it("gives the sole window the whole rect", () => {
    const out = assignMasterRects(["a"], { x: 0, y: 0, w: 100, h: 100 }, 10, 0.55);
    expect(out.get("a")).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });

  it("splits master/stack by masterRatio, honoring the gap", () => {
    const out = assignMasterRects(["a", "b"], { x: 0, y: 0, w: 100, h: 50 }, 10, 0.5);
    expect(out.get("a")).toEqual({ x: 0, y: 0, w: 45, h: 50 });
    expect(out.get("b")).toEqual({ x: 55, y: 0, w: 45, h: 50 });
  });

  it("stacks the non-master windows evenly in the remaining height", () => {
    const out = assignMasterRects(["a", "b", "c"], { x: 0, y: 0, w: 100, h: 90 }, 0, 0.5);
    expect(out.get("a")).toEqual({ x: 0, y: 0, w: 50, h: 90 });
    expect(out.get("b")).toEqual({ x: 50, y: 0, w: 50, h: 45 });
    expect(out.get("c")).toEqual({ x: 50, y: 45, w: 50, h: 45 });
  });

  it("reacts to a different masterRatio", () => {
    const out = assignMasterRects(["a", "b"], { x: 0, y: 0, w: 100, h: 50 }, 0, 0.75);
    expect(out.get("a")).toEqual({ x: 0, y: 0, w: 75, h: 50 });
    expect(out.get("b")).toEqual({ x: 75, y: 0, w: 25, h: 50 });
  });
});
