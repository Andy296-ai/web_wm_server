// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FsApiError,
  deletePath,
  downloadUrl,
  listDir,
  mediaUrl,
  searchFiles,
  writeFileText,
} from "./fsApi";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("mediaUrl / downloadUrl", () => {
  it("encodes each path segment but keeps slashes as structure", () => {
    expect(mediaUrl("Music/night drive.mp3")).toBe("/api/media/Music/night%20drive.mp3");
    expect(mediaUrl("a/b/c.mp4")).toBe("/api/media/a/b/c.mp4");
  });

  it("percent-encodes the whole query value for download", () => {
    expect(downloadUrl("docs/a b.txt")).toBe("/api/fs/download?path=docs%2Fa%20b.txt");
  });
});

describe("fetch-backed helpers", () => {
  it("listDir resolves with the parsed JSON on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ path: "", entries: [] }),
      }),
    );
    const result = await listDir("");
    expect(result).toEqual({ path: "", entries: [] });
  });

  it("throws FsApiError with the server-provided message and status on failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ error: "not_found" }),
      }),
    );
    await expect(listDir("nope")).rejects.toMatchObject(new FsApiError("not_found", 404));
  });

  it("writeFileText PUTs the path and text as JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetchMock);
    await writeFileText("a.txt", "hello");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/fs/write",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ path: "a.txt", text: "hello" }),
      }),
    );
  });

  it("deletePath DELETEs with the path in the query string", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetchMock);
    await deletePath("a.txt");
    expect(fetchMock).toHaveBeenCalledWith("/api/fs/delete?path=a.txt", {
      method: "DELETE",
      credentials: "include",
    });
  });

  it("searchFiles GETs with the query percent-encoded", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ entries: [] }) });
    vi.stubGlobal("fetch", fetchMock);
    const result = await searchFiles("read me");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/fs/search?q=read%20me",
      expect.objectContaining({ credentials: "include" }),
    );
    expect(result).toEqual({ entries: [] });
  });
});
