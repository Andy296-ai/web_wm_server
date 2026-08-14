import type { ProcessInfo } from "@webos-tide/shared";
import { createStore } from "../lib/store";
import { getWsClient } from "../ws/client";

export interface DiskState {
  mount: string;
  totalKb: number;
  usedKb: number;
}

export interface SysmonState {
  /** True once the first real `sysmon:stats` snapshot has arrived — distinguishes "still
   * loading" from "genuinely idle system" for the UI. */
  connected: boolean;
  cpuPercent: number;
  memTotalKb: number;
  memUsedKb: number;
  uptimeSec: number;
  netRxBps: number;
  netTxBps: number;
  disks: DiskState[];
  processes: ProcessInfo[];
}

const INITIAL_STATE: SysmonState = {
  connected: false,
  cpuPercent: 0,
  memTotalKb: 0,
  memUsedKb: 0,
  uptimeSec: 0,
  netRxBps: 0,
  netTxBps: 0,
  disks: [],
  processes: [],
};

const store = createStore<SysmonState>(INITIAL_STATE);

let refCount = 0;
let unsubscribeMessage: (() => void) | null = null;
let unsubscribeStatus: (() => void) | null = null;

function wire(): void {
  if (unsubscribeMessage) return;
  const client = getWsClient();

  unsubscribeMessage = client.onMessage((msg) => {
    if (msg.type !== "sysmon:stats") return;
    store.setState({
      connected: true,
      cpuPercent: msg.cpuPercent,
      memTotalKb: msg.memTotalKb,
      memUsedKb: msg.memUsedKb,
      uptimeSec: msg.uptimeSec,
      netRxBps: msg.netRxBps,
      netTxBps: msg.netTxBps,
      disks: msg.disks,
      processes: msg.processes,
    });
  });
  unsubscribeStatus = client.onStatusChange((status) => {
    if (status === "open") client.send({ type: "sysmon:subscribe" });
    else store.setState((s) => ({ ...s, connected: false }));
  });
  if (client.getStatus() === "open") client.send({ type: "sysmon:subscribe" });
}

function unwire(): void {
  getWsClient().send({ type: "sysmon:unsubscribe" });
  unsubscribeMessage?.();
  unsubscribeStatus?.();
  unsubscribeMessage = null;
  unsubscribeStatus = null;
  store.setState(INITIAL_STATE);
}

export const sysmonStore = {
  getSnapshot: store.getSnapshot,
  subscribe: store.subscribe,
  /**
   * Ref-counted so multiple mounted consumers share one WS subscription — the actual
   * `sysmon:subscribe`/`sysmon:unsubscribe` only fire on the first acquire / last release, not
   * once per mount. Call in a `useEffect`; the returned function is the cleanup.
   */
  acquire(): () => void {
    refCount++;
    wire();
    return () => {
      refCount--;
      if (refCount <= 0) unwire();
    };
  },
  killProcess(pid: number): void {
    getWsClient().send({ type: "sysmon:kill", pid });
  },
};
