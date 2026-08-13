// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { SHARED_PACKAGE_NAME } from "@webos-tide/shared";

describe("workspace linking", () => {
  it("resolves @webos-tide/shared from the web package", () => {
    expect(SHARED_PACKAGE_NAME).toBe("@webos-tide/shared");
  });
});
