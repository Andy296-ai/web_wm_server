import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { listUnits, SystemdError, unitStatus } from "./systemd.js";

function systemdAvailable(): boolean {
  try {
    execFileSync("systemctl", ["--version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

const describeIfSystemd = systemdAvailable() ? describe : describe.skip;

describeIfSystemd("listUnits (real systemctl)", () => {
  it("lists real services on this machine, including a near-universal one", async () => {
    const units = await listUnits();
    expect(units.length).toBeGreaterThan(0);
    expect(units.some((u) => u.unit === "systemd-journald.service")).toBe(true);
    const journald = units.find((u) => u.unit === "systemd-journald.service");
    expect(journald?.active).toBe("active");
  });

  it("every parsed unit has all fields populated", async () => {
    const units = await listUnits();
    for (const u of units.slice(0, 20)) {
      expect(u.unit.length).toBeGreaterThan(0);
      expect(u.load.length).toBeGreaterThan(0);
      expect(u.active.length).toBeGreaterThan(0);
      expect(u.sub.length).toBeGreaterThan(0);
    }
  });
});

describeIfSystemd("unitStatus (real systemctl)", () => {
  it("returns real status text for a real, always-present unit", async () => {
    const text = await unitStatus("systemd-journald.service");
    expect(text).toContain("systemd-journald.service");
    expect(text).toContain("Active:");
  });

  it("returns real status text (not a thrown error) for a real unit that's simply inactive", async () => {
    // exits non-zero for an inactive-but-real unit too, but with genuinely useful status text
    // on stdout — verified directly against this machine's real systemctl before writing this
    // assertion (see docs/decisions.md).
    const text = await unitStatus("apparmor.service");
    expect(text).toContain("apparmor.service");
    expect(text).toContain("Active:");
  });

  it("throws a SystemdError for a unit that doesn't exist at all (message on stderr, not stdout)", async () => {
    await expect(
      unitStatus("webos-tide-definitely-not-a-real-unit.service"),
    ).rejects.toBeInstanceOf(SystemdError);
  });
});
