import type { ServerWsMessage } from "@webos-tide/shared";
import { SystemSampler } from "./sysmon.js";

interface SocketLike {
  readyState: number;
  OPEN: number;
  send(data: string): void;
}

/** Ticks the shared `SystemSampler` on a single interval and fans the result out to every
 * subscribed socket — NOT one sampler/interval per socket. Two browser tabs open at once would
 * otherwise each call `.sample()` independently within milliseconds of each other, and since
 * `SystemSampler` computes rates from a delta against its OWN last call, that near-zero time gap
 * produces wildly noisy CPU%/network-rate numbers (tiny dt in the denominator). One shared ticker
 * means every subscriber sees the exact same, cleanly `intervalMs`-spaced numbers. */
export class SysmonHub {
  private readonly sampler = new SystemSampler();
  private readonly subscribers = new Set<SocketLike>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastMessage: string | null = null;

  constructor(
    private readonly diskMounts: readonly string[] = ["/"],
    private readonly intervalMs = 2000,
  ) {}

  subscribe(socket: SocketLike): void {
    const isNew = !this.subscribers.has(socket);
    this.subscribers.add(socket);
    if (!this.timer) {
      this.tick(); // first-ever subscriber: sample right away instead of waiting intervalMs
      this.timer = setInterval(() => this.tick(), this.intervalMs);
    } else if (isNew && this.lastMessage) {
      socket.send(this.lastMessage); // late joiner — replay the latest snapshot immediately
    }
  }

  unsubscribe(socket: SocketLike): void {
    this.subscribers.delete(socket);
    if (this.subscribers.size === 0 && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.subscribers.clear();
  }

  private tick(): void {
    const snapshot = this.sampler.sample(this.diskMounts);
    const msg: ServerWsMessage = { type: "sysmon:stats", ...snapshot };
    this.lastMessage = JSON.stringify(msg);
    for (const socket of this.subscribers) {
      if (socket.readyState === socket.OPEN) socket.send(this.lastMessage);
    }
  }
}
