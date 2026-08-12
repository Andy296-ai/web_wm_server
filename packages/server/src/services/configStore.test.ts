import { mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DEFAULT_CONF } from "@webos-tide/shared";
import { describe, expect, it } from "vitest";
import { createConfigStore } from "./configStore.js";

function tmpConfPath(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-configstore-test-"));
  return path.join(dir, "nested", "webos.conf");
}

describe("createConfigStore", () => {
  it("bootstraps DEFAULT_CONF (creating parent dirs) when the file doesn't exist", async () => {
    const confPath = tmpConfPath();
    const store = await createConfigStore(confPath);
    expect(store.getText()).toBe(DEFAULT_CONF);
    expect(await readFile(confPath, "utf8")).toBe(DEFAULT_CONF);
  });

  it("reads an existing file as-is instead of overwriting it", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "webos-tide-configstore-test-"));
    const confPath = path.join(dir, "webos.conf");
    const custom = "general {\n    layout = master\n}\n";
    const { writeFile } = await import("node:fs/promises");
    await writeFile(confPath, custom, "utf8");

    const store = await createConfigStore(confPath);
    expect(store.getText()).toBe(custom);
  });

  it("rejects invalid text without writing or mutating cached state", async () => {
    const confPath = tmpConfPath();
    const store = await createConfigStore(confPath);

    const result = await store.setText("general {\n    layout\n");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);

    expect(store.getText()).toBe(DEFAULT_CONF);
    expect(await readFile(confPath, "utf8")).toBe(DEFAULT_CONF);
  });

  it("atomically writes valid text and updates cached state", async () => {
    const confPath = tmpConfPath();
    const store = await createConfigStore(confPath);
    const next = "general {\n    layout = master\n}\n";

    const result = await store.setText(next);
    expect(result.ok).toBe(true);
    expect(store.getText()).toBe(next);
    expect(await readFile(confPath, "utf8")).toBe(next);
  });
});
