import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time string comparison that also avoids leaking length via a fixed-size digest. */
export function safeEqual(a: string, b: string): boolean {
  const ah = createHash("sha256").update(a).digest();
  const bh = createHash("sha256").update(b).digest();
  return timingSafeEqual(ah, bh);
}
