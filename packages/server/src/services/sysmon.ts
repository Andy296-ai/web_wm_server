import { readFileSync, readdirSync, statfsSync } from "node:fs";

/** USER_HZ — the tick rate `/proc/[pid]/stat`'s utime/stime are counted in. Not exposed to Node
 * without a syscall Node doesn't wrap (`sysconf(_SC_CLK_TCK)`); 100 is the value on effectively
 * every Linux kernel/distro in practice (x86/arm, not exotic HZ-1000 kernel builds), so it's
 * hardcoded rather than shelling out to `getconf` on every sample. See docs/decisions.md. */
const CLK_TCK = 100;

/** A safety ceiling, NOT a "top N by usage" display curation — an ordinary desktop has a few
 * hundred processes (this dev machine: ~340) and the client's search box needs to find any of
 * them by pid/name regardless of how little CPU/memory they're using (a hung process worth
 * killing is often sitting at ~0% CPU, which a resource-based top-N cap would hide from search
 * entirely). Only kicks in on a genuinely pathological process count. */
const MAX_PROCESSES = 2000;

export interface CpuTimes {
  idle: number;
  total: number;
}

/** First line of `/proc/stat`: `cpu  user nice system idle iowait irq softirq steal guest
 * guest_nice`. `idle` folds in iowait — both count as "not doing work" for a percent-busy figure. */
export function readCpuTimes(): CpuTimes {
  const line = readFileSync("/proc/stat", "utf8").split("\n")[0] ?? "";
  const nums = line.trim().split(/\s+/).slice(1).map(Number);
  const idle = (nums[3] ?? 0) + (nums[4] ?? 0);
  const total = nums.reduce((a, b) => a + b, 0);
  return { idle, total };
}

/** `/proc/stat` counters are cumulative since boot — percent-busy needs two samples. */
export function cpuPercent(prev: CpuTimes, curr: CpuTimes): number {
  const totalDelta = curr.total - prev.total;
  if (totalDelta <= 0) return 0;
  const idleDelta = curr.idle - prev.idle;
  return Math.max(0, Math.min(100, ((totalDelta - idleDelta) / totalDelta) * 100));
}

export interface MemInfo {
  totalKb: number;
  usedKb: number;
}

/** `MemAvailable` (not `MemFree`) is what "used" should be measured against — it already accounts
 * for reclaimable cache/buffers the kernel would hand back to a new allocation, which `MemFree`
 * alone would count as "used" and wildly overstate real memory pressure. */
export function readMemory(): MemInfo {
  const text = readFileSync("/proc/meminfo", "utf8");
  const get = (key: string): number => {
    const m = text.match(new RegExp(`^${key}:\\s+(\\d+)`, "m"));
    return m ? Number(m[1]) : 0;
  };
  const totalKb = get("MemTotal");
  const availableKb = get("MemAvailable");
  return { totalKb, usedKb: Math.max(0, totalKb - availableKb) };
}

export function readUptimeSec(): number {
  const text = readFileSync("/proc/uptime", "utf8");
  return Number(text.trim().split(/\s+/)[0] ?? 0);
}

export interface NetTotals {
  rxBytes: number;
  txBytes: number;
}

/** Sums every interface except loopback — `lo` traffic isn't network activity a desktop user
 * cares about and would otherwise dominate the "real" interfaces' numbers. */
export function readNetTotals(): NetTotals {
  const lines = readFileSync("/proc/net/dev", "utf8").split("\n").slice(2);
  let rxBytes = 0;
  let txBytes = 0;
  for (const line of lines) {
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const iface = line.slice(0, idx).trim();
    if (!iface || iface === "lo") continue;
    const fields = line
      .slice(idx + 1)
      .trim()
      .split(/\s+/)
      .map(Number);
    rxBytes += fields[0] ?? 0;
    txBytes += fields[8] ?? 0;
  }
  return { rxBytes, txBytes };
}

export interface NetSample extends NetTotals {
  atMs: number;
}

/** A negative delta (interface reset/replaced, counter wrapped) is clamped to 0 rather than
 * shown as negative throughput. */
export function netRates(prev: NetSample, curr: NetSample): { rxBps: number; txBps: number } {
  const dtSec = (curr.atMs - prev.atMs) / 1000;
  if (dtSec <= 0) return { rxBps: 0, txBps: 0 };
  return {
    rxBps: Math.max(0, curr.rxBytes - prev.rxBytes) / dtSec,
    txBps: Math.max(0, curr.txBytes - prev.txBytes) / dtSec,
  };
}

export interface DiskInfo {
  mount: string;
  totalKb: number;
  usedKb: number;
}

export function readDisk(mount: string): DiskInfo {
  const st = statfsSync(mount);
  return {
    mount,
    totalKb: (st.blocks * st.bsize) / 1024,
    usedKb: ((st.blocks - st.bfree) * st.bsize) / 1024,
  };
}

export function listPids(): number[] {
  return readdirSync("/proc")
    .filter((name) => /^\d+$/.test(name))
    .map(Number);
}

export function currentUid(): number {
  return process.getuid?.() ?? -1;
}

interface ProcStatTimes {
  utime: number;
  stime: number;
}

/** `/proc/[pid]/stat`'s 2nd field (`comm`) is parenthesized and may itself contain spaces or
 * parens, so fields can't just be `split(" ")` from the start — skip to the LAST `)` first, then
 * the remaining fields are fixed-position from `state` (stat field 3) onward. */
function readProcStatTimes(pid: number): ProcStatTimes | null {
  try {
    const text = readFileSync(`/proc/${pid}/stat`, "utf8");
    const closeParen = text.lastIndexOf(")");
    const rest = text
      .slice(closeParen + 2)
      .trim()
      .split(/\s+/);
    return { utime: Number(rest[11] ?? 0), stime: Number(rest[12] ?? 0) };
  } catch {
    return null; // process exited between listPids() and this read — not an error
  }
}

interface ProcStatic {
  name: string;
  uid: number;
  memKb: number;
}

function readProcStatic(pid: number): ProcStatic | null {
  try {
    const text = readFileSync(`/proc/${pid}/status`, "utf8");
    const name = text.match(/^Name:\s+(.+)$/m)?.[1]?.trim() ?? `pid ${pid}`;
    const uid = Number(text.match(/^Uid:\s+(\d+)/m)?.[1] ?? -1);
    const memKb = Number(text.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0);
    return { name, uid, memKb };
  } catch {
    return null;
  }
}

export interface ProcessSnapshot {
  pid: number;
  name: string;
  cpuPercent: number;
  memKb: number;
  ownedByCurrentUser: boolean;
}

export interface SystemSnapshot {
  cpuPercent: number;
  memTotalKb: number;
  memUsedKb: number;
  uptimeSec: number;
  netRxBps: number;
  netTxBps: number;
  disks: DiskInfo[];
  processes: ProcessSnapshot[];
}

/**
 * Holds the previous CPU/network/per-process samples needed to turn `/proc`'s cumulative
 * counters into rates — a fresh `SystemSampler` gives everything a 0%/0bps first reading (no
 * prior sample to diff against) and real numbers from the second `sample()` on.
 */
export class SystemSampler {
  private prevCpu: CpuTimes | null = null;
  private prevNet: NetSample | null = null;
  private readonly prevProcTimes = new Map<number, ProcStatTimes & { atMs: number }>();

  sample(diskMounts: readonly string[]): SystemSnapshot {
    const now = Date.now();
    const uid = currentUid();

    const cpuNow = readCpuTimes();
    const cpu = this.prevCpu ? cpuPercent(this.prevCpu, cpuNow) : 0;
    this.prevCpu = cpuNow;

    const netNow: NetSample = { ...readNetTotals(), atMs: now };
    const net = this.prevNet ? netRates(this.prevNet, netNow) : { rxBps: 0, txBps: 0 };
    this.prevNet = netNow;

    const mem = readMemory();

    const seenPids = new Set<number>();
    const processes: ProcessSnapshot[] = [];
    for (const pid of listPids()) {
      const times = readProcStatTimes(pid);
      const info = readProcStatic(pid);
      if (!times || !info) continue;
      seenPids.add(pid);

      const prev = this.prevProcTimes.get(pid);
      let cpuPct = 0;
      if (prev) {
        const dtSec = (now - prev.atMs) / 1000;
        const ticks = times.utime - prev.utime + (times.stime - prev.stime);
        if (dtSec > 0) cpuPct = Math.max(0, (ticks / CLK_TCK / dtSec) * 100);
      }
      this.prevProcTimes.set(pid, { ...times, atMs: now });

      processes.push({
        pid,
        name: info.name,
        cpuPercent: cpuPct,
        memKb: info.memKb,
        ownedByCurrentUser: info.uid === uid,
      });
    }
    for (const pid of this.prevProcTimes.keys()) {
      if (!seenPids.has(pid)) this.prevProcTimes.delete(pid);
    }
    processes.sort((a, b) => b.cpuPercent - a.cpuPercent || b.memKb - a.memKb);

    return {
      cpuPercent: cpu,
      memTotalKb: mem.totalKb,
      memUsedKb: mem.usedKb,
      uptimeSec: readUptimeSec(),
      netRxBps: net.rxBps,
      netTxBps: net.txBps,
      disks: diskMounts.map(readDisk),
      processes: processes.slice(0, MAX_PROCESSES),
    };
  }
}

/** Re-checks ownership against the LIVE `/proc/[pid]/status`, not whatever the client's last
 * snapshot said — a process can exit and its pid get reused between a snapshot being sent and
 * the user clicking "kill" on it. Restricted to the server's own OS user regardless of what the
 * request claims (per the confirmed scope — see docs/decisions.md). */
export function killProcess(pid: number): { ok: boolean; error?: string } {
  const info = readProcStatic(pid);
  if (!info) return { ok: false, error: "процесс не найден" };
  if (info.uid !== currentUid()) return { ok: false, error: "не ваш процесс" };
  try {
    process.kill(pid, "SIGTERM");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
