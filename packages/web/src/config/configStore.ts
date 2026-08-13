import {
  DEFAULT_WEBOS_CONFIG,
  parseConf,
  resolveConfig,
  setConfigValue,
  type ConfigError,
  type WebosConfig,
} from "@webos-tide/shared";
import { createStore } from "../lib/store";

export interface ConfigState {
  text: string;
  config: WebosConfig;
  loaded: boolean;
}

export type ApplyResult = { ok: true } | { ok: false; errors: ConfigError[] };

const store = createStore<ConfigState>({
  text: "",
  config: DEFAULT_WEBOS_CONFIG,
  loaded: false,
});

function resolveFromText(text: string): WebosConfig {
  return resolveConfig(parseConf(text));
}

async function fetchConfig(): Promise<void> {
  const res = await fetch("/api/config", { credentials: "include" });
  if (!res.ok) return;
  const data = (await res.json()) as { text: string };
  store.setState({ text: data.text, config: resolveFromText(data.text), loaded: true });
}

async function applyText(text: string): Promise<ApplyResult> {
  const res = await fetch("/api/config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ text }),
  });
  if (res.ok) {
    store.setState({ text, config: resolveFromText(text), loaded: true });
    return { ok: true };
  }
  const body = (await res.json().catch(() => ({}))) as { errors?: ConfigError[] };
  return { ok: false, errors: body.errors ?? [] };
}

/** Edits a single key (e.g. "decoration:blur:size") on top of the current text and PUTs the
 * result — what quick settings sliders/buttons use. */
async function patchValue(flatPath: string, value: string): Promise<ApplyResult> {
  const next = setConfigValue(store.getSnapshot().text, flatPath, value);
  return applyText(next);
}

export const configStore = {
  getSnapshot: store.getSnapshot,
  subscribe: store.subscribe,
  fetchConfig,
  applyText,
  patchValue,
};
