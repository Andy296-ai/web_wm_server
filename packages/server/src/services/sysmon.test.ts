import { spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  cpuPercent,
  currentUid,
  killProcess,
  listPids,
  netRates,
  readCpuTimes,
  readDisk,
  readMemory,
  readNetTotals,
  readUptimeSec,
  SystemSampler,
} from "./sysmon.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function burnCpuMs(ms: number): void {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    // busy loop — needs real CPU time to show up in this process's utime/stime
  }
}

describe("readCpuTimes / cpuPercent — real /proc/stat", () => {
  it("reads non-negative, monotonically non-decreasing counters", () => {
    const a = readCpuTimes();
    expect(a.total).toBeGreaterThan(0);
    expect(a.idle).toBeGreaterThanOrEqual(0);
    expect(a.idle).toBeLessThanOrEqual(a.total);
    const b = readCpuTimes();
    expect(b.total).toBeGreaterThanOrEqual(a.total);
  });

  it("computes a percentage in [0, 100] from two real samples", async () => {
    const a = readCpuTimes();
    await sleep(150);
    const b = readCpuTimes();
    const pct = cpuPercent(a, b);
    expect(pct).toBeGreaterThanOrEqual(0);
    expect(pct).toBeLessThanOrEqual(100);
  });

  it("returns 0 instead of NaN/negative when totalDelta is 0", () => {
    const sample = readCpuTimes();
    expect(cpuPercent(sample, sample)).toBe(0);
  });
});

describe("readMemory — real /proc/meminfo", () => {
  it("returns a sane total/used relationship", () => {
    const mem = readMemory();
    expect(mem.totalKb).toBeGreaterThan(0);
    expect(mem.usedKb).toBeGreaterThanOrEqual(0);
    expect(mem.usedKb).toBeLessThanOrEqual(mem.totalKb);
  });
});

describe("readUptimeSec — real /proc/uptime", () => {
  it("returns a positive number of seconds", () => {
    expect(readUptimeSec()).toBeGreaterThan(0);
  });
});

describe("readNetTotals / netRates — real /proc/net/dev", () => {
  it("returns non-negative byte totals excluding lo", () => {
    const totals = readNetTotals();
    expect(totals.rxBytes).toBeGreaterThanOrEqual(0);
    expect(totals.txBytes).toBeGreaterThanOrEqual(0);
  });

  it("computes non-negative rates from two real samples over time", async () => {
    const a = { ...readNetTotals(), atMs: Date.now() };
    await sleep(120);
    const b = { ...readNetTotals(), atMs: Date.now() };
    const rates = netRates(a, b);
    expect(rates.rxBps).toBeGreaterThanOrEqual(0);
    expect(rates.txBps).toBeGreaterThanOrEqual(0);
  });

  it("clamps a decreasing counter (interface reset) to 0 instead of going negative", () => {
    const a = { rxBytes: 1000, txBytes: 1000, atMs: 0 };
    const b = { rxBytes: 500, txBytes: 2000, atMs: 1000 };
    const rates = netRates(a, b);
    expect(rates.rxBps).toBe(0);
    expect(rates.txBps).toBe(1000);
  });
});

describe("readDisk — real statfs", () => {
  it("reports a sane total/used relationship for the root filesystem", () => {
    const disk = readDisk("/");
    expect(disk.totalKb).toBeGreaterThan(0);
    expect(disk.usedKb).toBeGreaterThanOrEqual(0);
    expect(disk.usedKb).toBeLessThanOrEqual(disk.totalKb);
  });
});

describe("listPids / currentUid — real /proc", () => {
  it("includes this test process' own pid", () => {
    expect(listPids()).toContain(process.pid);
  });

  it("matches Node's own getuid()", () => {
    expect(currentUid()).toBe(process.getuid?.());
  });
});

describe("SystemSampler", () => {
  it("finds this test process among the sampled processes, owned by the current user", async () => {
    const sampler = new SystemSampler();
    sampler.sample(["/"]);
    await sleep(120);
    const snapshot = sampler.sample(["/"]);

    expect(snapshot.memTotalKb).toBeGreaterThan(0);
    expect(snapshot.memUsedKb).toBeLessThanOrEqual(snapshot.memTotalKb);
    expect(snapshot.disks[0]?.mount).toBe("/");

    const self = snapshot.processes.find((p) => p.pid === process.pid);
    expect(self).toBeDefined();
    expect(self?.ownedByCurrentUser).toBe(true);
    expect(self?.cpuPercent).toBeGreaterThanOrEqual(0);
  });

  it("reports a rising CPU% for a process actively burning CPU between samples", async () => {
    const sampler = new SystemSampler();
    sampler.sample(["/"]);
    burnCpuMs(150);
    const snapshot = sampler.sample(["/"]);
    const self = snapshot.processes.find((p) => p.pid === process.pid);
    expect(self?.cpuPercent).toBeGreaterThan(0);
  });

  it("includes every real process on this machine, not just a resource-usage top-N", () => {
    const sampler = new SystemSampler();
    const snapshot = sampler.sample(["/"]);
    // a real, low-CPU/low-memory process (this test runner itself) must still be present —
    // proves the cap isn't silently hiding idle processes a search would need to find.
    expect(snapshot.processes.some((p) => p.pid === process.pid)).toBe(true);
    expect(snapshot.processes.length).toBeLessThanOrEqual(2000);
  });
});

describe("killProcess", () => {
  it("refuses to kill a process it doesn't own (real, unmodified pid 1)", () => {
    const result = killProcess(1);
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it("returns an error for a pid that doesn't exist", () => {
    const result = killProcess(999_999);
    expect(result.ok).toBe(false);
  });

  it("really terminates a real child process it owns", async () => {
    const child = spawn("sleep", ["30"]);
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", () => resolve());
      child.once("error", reject);
    });

    const result = killProcess(child.pid as number);
    expect(result.ok).toBe(true);

    const exitCode = await new Promise<{ code: number | null; signal: string | null }>(
      (resolve) => {
        child.once("exit", (code, signal) => resolve({ code, signal }));
      },
    );
    expect(exitCode.signal).toBe("SIGTERM");
  });
});
