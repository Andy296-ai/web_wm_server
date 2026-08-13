// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { configStore } from "./configStore";

function mockFetchOnce(status: number, body: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("configStore.fetchConfig", () => {
  it("loads text and a resolved config on success", async () => {
    mockFetchOnce(200, { text: "general {\n    layout = master\n}\n" });
    await configStore.fetchConfig();
    const snap = configStore.getSnapshot();
    expect(snap.loaded).toBe(true);
    expect(snap.text).toContain("layout = master");
    expect(snap.config.general.layout).toBe("master");
  });

  it("leaves state untouched when the request fails", async () => {
    mockFetchOnce(200, { text: "general {\n    layout = dwindle\n}\n" });
    await configStore.fetchConfig();
    const before = configStore.getSnapshot();

    mockFetchOnce(401, { error: "unauthorized" });
    await configStore.fetchConfig();
    expect(configStore.getSnapshot()).toEqual(before);
  });
});

describe("configStore.applyText", () => {
  it("updates state and returns ok on a successful PUT", async () => {
    mockFetchOnce(200, {});
    const result = await configStore.applyText("general {\n    layout = master\n}\n");
    expect(result).toEqual({ ok: true });
    expect(configStore.getSnapshot().config.general.layout).toBe("master");
  });

  it("returns the error list and does not touch state on a 400", async () => {
    mockFetchOnce(200, { text: "general {\n    layout = dwindle\n}\n" });
    await configStore.fetchConfig();
    const before = configStore.getSnapshot();

    mockFetchOnce(400, { errors: [{ line: 2, message: "bad" }] });
    const result = await configStore.applyText("general {\n  broken\n");
    expect(result).toEqual({ ok: false, errors: [{ line: 2, message: "bad" }] });
    expect(configStore.getSnapshot()).toEqual(before);
  });
});

describe("configStore.patchValue", () => {
  it("edits the current text with the shared writer, then PUTs the result", async () => {
    mockFetchOnce(200, { text: "general {\n    rounding = 10\n}\n" });
    await configStore.fetchConfig();

    mockFetchOnce(200, {});
    const result = await configStore.patchValue("general:rounding", "16");
    expect(result).toEqual({ ok: true });
    expect(configStore.getSnapshot().text).toContain("rounding = 16");
    expect(configStore.getSnapshot().config.general.rounding).toBe(16);
  });
});
