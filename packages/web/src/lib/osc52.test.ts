// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { decodeOsc52Payload } from "./osc52";

function b64(text: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}

describe("decodeOsc52Payload", () => {
  it("decodes a selection-prefixed payload (c;<base64>)", () => {
    expect(decodeOsc52Payload(`c;${b64("hello clipboard")}`)).toBe("hello clipboard");
  });

  it("decodes UTF-8 text correctly, not just ASCII", () => {
    expect(decodeOsc52Payload(`c;${b64("привет 👋")}`)).toBe("привет 👋");
  });

  it("returns null for a query payload (c;?) — never answers clipboard reads", () => {
    expect(decodeOsc52Payload("c;?")).toBeNull();
  });

  it("returns null for empty payload", () => {
    expect(decodeOsc52Payload("c;")).toBeNull();
  });

  it("returns null for invalid base64 instead of throwing", () => {
    expect(() => decodeOsc52Payload("c;not-valid-base64!!!")).not.toThrow();
    expect(decodeOsc52Payload("c;not-valid-base64!!!")).toBeNull();
  });

  it("handles a payload with no selection prefix (just base64)", () => {
    expect(decodeOsc52Payload(b64("no prefix"))).toBe("no prefix");
  });
});
