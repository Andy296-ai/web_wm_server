import { describe, expect, it } from "vitest";
import { createSessionStore } from "./sessionStore.js";

describe("createSessionStore", () => {
  it("creates unique, valid tokens", () => {
    const store = createSessionStore();
    const a = store.create();
    const b = store.create();
    expect(a).not.toBe(b);
    expect(store.touch(a)).toBe(true);
    expect(store.touch(b)).toBe(true);
    expect(store.size).toBe(2);
  });

  it("rejects unknown tokens", () => {
    const store = createSessionStore();
    expect(store.touch("nonexistent")).toBe(false);
  });

  it("destroy invalidates a token immediately", () => {
    const store = createSessionStore();
    const token = store.create();
    store.destroy(token);
    expect(store.touch(token)).toBe(false);
  });

  it("expires a token once its sliding TTL elapses", async () => {
    const store = createSessionStore(10);
    const token = store.create();
    expect(store.touch(token)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(store.touch(token)).toBe(false);
  });

  it("touch refreshes the sliding expiry", async () => {
    const store = createSessionStore(30);
    const token = store.create();
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(store.touch(token)).toBe(true); // refreshes to now+30
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(store.touch(token)).toBe(true); // would be dead on the original 30ms budget
  });
});
