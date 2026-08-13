import { createStore } from "../lib/store";

export type NotifTone = "ok" | "warn" | "err";

export interface Notif {
  id: number;
  title: string;
  body: string;
  tone: NotifTone;
}

const NOTIF_TIMEOUT_MS = 4200;

let seq = 0;
const store = createStore<Notif[]>([]);

export function notify(title: string, body: string, tone: NotifTone = "ok"): void {
  const n: Notif = { id: ++seq, title, body, tone };
  store.setState((prev) => [...prev, n]);
  setTimeout(() => dismiss(n.id), NOTIF_TIMEOUT_MS);
}

export function dismiss(id: number): void {
  store.setState((prev) => prev.filter((n) => n.id !== id));
}

export const notifStore = store;
