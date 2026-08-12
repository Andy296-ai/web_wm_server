import { randomBytes } from "node:crypto";
import { SESSION_TTL_MS } from "../constants.js";

export interface SessionStore {
  create(): string;
  /** Returns true and refreshes the sliding expiry if `token` is a live session. */
  touch(token: string): boolean;
  destroy(token: string): void;
  get size(): number;
}

/** In-memory session store: single-instance deployment (no Redis), sliding TTL. */
export function createSessionStore(ttlMs: number = SESSION_TTL_MS): SessionStore {
  const sessions = new Map<string, number>();

  return {
    create() {
      const token = randomBytes(32).toString("hex");
      sessions.set(token, Date.now() + ttlMs);
      return token;
    },
    touch(token) {
      const expiresAt = sessions.get(token);
      if (expiresAt === undefined) return false;
      if (Date.now() > expiresAt) {
        sessions.delete(token);
        return false;
      }
      sessions.set(token, Date.now() + ttlMs);
      return true;
    },
    destroy(token) {
      sessions.delete(token);
    },
    get size() {
      return sessions.size;
    },
  };
}
