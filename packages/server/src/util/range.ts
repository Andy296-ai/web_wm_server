export interface RangeResult {
  start: number;
  end: number;
}

/** Parses a single-range `Range: bytes=start-end` header against a known file `size`. Returns
 * null when absent, unparseable, or unsatisfiable — callers should then serve the full file. */
export function parseRange(header: string | undefined, size: number): RangeResult | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, startStr, endStr] = match as unknown as [string, string, string];
  if (!startStr && !endStr) return null;

  let start: number;
  let end: number;
  if (!startStr) {
    const suffixLength = parseInt(endStr, 10);
    start = Math.max(0, size - suffixLength);
    end = size - 1;
  } else {
    start = parseInt(startStr, 10);
    end = endStr ? parseInt(endStr, 10) : size - 1;
  }

  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) return null;
  return { start, end: Math.min(end, size - 1) };
}
