import { describe, expect, it } from "vitest";
import { parseRange } from "./range.js";

describe("parseRange", () => {
  it("returns null when no header is given", () => {
    expect(parseRange(undefined, 1000)).toBeNull();
  });

  it("parses a start-end range", () => {
    expect(parseRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=100-199", 1000)).toEqual({ start: 100, end: 199 });
  });

  it("parses an open-ended range (start to EOF)", () => {
    expect(parseRange("bytes=900-", 1000)).toEqual({ start: 900, end: 999 });
  });

  it("parses a suffix range (last N bytes)", () => {
    expect(parseRange("bytes=-500", 1000)).toEqual({ start: 500, end: 999 });
  });

  it("clamps a suffix range longer than the file to the whole file", () => {
    expect(parseRange("bytes=-5000", 1000)).toEqual({ start: 0, end: 999 });
  });

  it("clamps an end past EOF to the last byte", () => {
    expect(parseRange("bytes=500-5000", 1000)).toEqual({ start: 500, end: 999 });
  });

  it("returns null for a malformed header", () => {
    expect(parseRange("not a range", 1000)).toBeNull();
    expect(parseRange("bytes=", 1000)).toBeNull();
  });

  it("returns null for an unsatisfiable range (start past EOF, or start > end)", () => {
    expect(parseRange("bytes=2000-3000", 1000)).toBeNull();
    expect(parseRange("bytes=500-100", 1000)).toBeNull();
  });
});
