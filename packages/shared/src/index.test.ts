import { describe, expect, it } from "vitest";
import { SHARED_PACKAGE_NAME } from "./index";

describe("shared package", () => {
  it("exposes its package name", () => {
    expect(SHARED_PACKAGE_NAME).toBe("@webos-tide/shared");
  });
});
