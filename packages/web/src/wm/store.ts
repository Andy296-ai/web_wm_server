import type { WebosConfig } from "@webos-tide/shared";
import { APPS } from "../apps/registry";
import { configStore } from "../config/configStore";
import { createStore } from "../lib/store";
import { findInDirection, type RectItem } from "./directional";
import { computeTiledLayout } from "./layout";
import { clampMasterRatio, DEFAULT_MASTER_RATIO } from "./master";
import {
  chooseSplitDir,
  clampRatio,
  findResizableAncestor,
  insertLeaf,
  removeLeaf,
  type LeafNode,
  type SplitDir,
  type TreeState,
} from "./tree";
import type { AppId, Direction, Rect, WmWindow } from "./types";

export const WORKSPACE_COUNT = 10;
export const BAR_HEIGHT = 36;
const MIN_FLOAT_W = 240;
const MIN_FLOAT_H = 160;
const RESIZE_STEP = 0.06;
const FLOAT_RESIZE_STEP = 40;

interface WorkspaceState {
  tree: TreeState;
  masterOrder: string[];
  masterRatio: number;
}

export interface WmState {
  windows: Record<string, WmWindow>;
  leaves: Record<string, LeafNode>;
  workspaces: WorkspaceState[];
  activeWs: number;
  focusedId: string | null;
  zCounter: number;
  seq: number;
}

function makeWorkspace(): WorkspaceState {
  return { tree: { root: null }, masterOrder: [], masterRatio: DEFAULT_MASTER_RATIO };
}

function initialState(): WmState {
  return {
    windows: {},
    leaves: {},
    workspaces: Array.from({ length: WORKSPACE_COUNT }, makeWorkspace),
    activeWs: 0,
    focusedId: null,
    zCounter: 10,
    seq: 0,
  };
}

function omit<T extends Record<string, unknown>>(obj: T, key: string): T {
  const copy = { ...obj };
  delete copy[key];
  return copy;
}

function getAnimMs(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--anim");
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? 240 : n;
}

export function createWmStore(getConfig: () => WebosConfig) {
  let state: WmState = initialState();
  const store = createStore<WmState>(state);

  function commit(): void {
    state = { ...state };
    store.setState(state);
  }

  function updateWindow(id: string, patch: Partial<WmWindow>): void {
    const win = state.windows[id];
    if (!win) return;
    state.windows = { ...state.windows, [id]: { ...win, ...patch } };
  }

  function bumpZ(id: string): void {
    state.zCounter += 1;
    updateWindow(id, { z: state.zCounter });
  }

  function setFocus(id: string | null): void {
    state.focusedId = id;
    if (id) bumpZ(id);
  }

  function windowsOn(ws: number): WmWindow[] {
    return Object.values(state.windows).filter((w) => w.ws === ws);
  }

  function rectItemsOn(ws: number): RectItem[] {
    return windowsOn(ws)
      .filter((w) => w.rect)
      .map((w) => ({ id: w.id, rect: w.rect as Rect }));
  }

  function layoutWorkspace(wsIndex: number): void {
    const ws = state.workspaces[wsIndex];
    if (!ws) return;
    const config = getConfig();
    const { gapsIn, gapsOut } = config.general;
    const avail: Rect = {
      x: gapsOut,
      y: gapsOut,
      w: window.innerWidth - gapsOut * 2,
      h: window.innerHeight - BAR_HEIGHT - gapsOut * 2,
    };
    const rects = computeTiledLayout({
      layout: config.general.layout,
      tree: ws.tree,
      masterOrder: ws.masterOrder,
      masterRatio: ws.masterRatio,
      rect: avail,
      gapsIn,
    });
    for (const [id, rect] of rects) updateWindow(id, { rect });

    const fsRect: Rect = { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight - BAR_HEIGHT };
    for (const win of windowsOn(wsIndex)) {
      if (win.fullscreen) updateWindow(win.id, { rect: fsRect });
      else if (win.floating) updateWindow(win.id, { rect: win.frect });
    }
  }

  function insertIntoTiling(ws: number, id: string, preferHostOf: string | null): void {
    const wsState = state.workspaces[ws] as WorkspaceState;
    const hostWin = preferHostOf ? state.windows[preferHostOf] : null;
    const hostLeaf =
      hostWin && hostWin.id !== id && hostWin.ws === ws && !hostWin.floating
        ? (state.leaves[hostWin.id] ?? null)
        : null;
    const dir = chooseSplitDir(hostLeaf ? (hostWin?.rect ?? undefined) : undefined);
    const leaf = insertLeaf(wsState.tree, id, hostLeaf, dir);
    state.leaves = { ...state.leaves, [id]: leaf };
    wsState.masterOrder = [...wsState.masterOrder, id];
  }

  function removeFromTiling(ws: number, id: string): void {
    const wsState = state.workspaces[ws] as WorkspaceState;
    const leaf = state.leaves[id];
    if (leaf) {
      removeLeaf(wsState.tree, leaf);
      state.leaves = omit(state.leaves, id);
    }
    wsState.masterOrder = wsState.masterOrder.filter((x) => x !== id);
  }

  function spawn(appId: AppId): WmWindow {
    const def = APPS[appId];
    const id = `w${++state.seq}`;
    const ws = state.activeWs;
    const [fw, fh] = def.size;
    const frect: Rect = {
      x: (window.innerWidth - fw) / 2,
      y: (window.innerHeight - BAR_HEIGHT - fh) / 2,
      w: fw,
      h: fh,
    };
    const win: WmWindow = {
      id,
      appId,
      docTitle: null,
      ws,
      floating: false,
      fullscreen: false,
      rect: null,
      frect,
      z: ++state.zCounter,
      dying: false,
    };
    state.windows = { ...state.windows, [id]: win };

    insertIntoTiling(ws, id, state.focusedId);
    layoutWorkspace(ws);
    setFocus(id);
    commit();
    return state.windows[id] as WmWindow;
  }

  function openApp(appId: AppId): WmWindow {
    const def = APPS[appId];
    if (def.singleton) {
      const existing = Object.values(state.windows).find((w) => w.appId === appId);
      if (existing) {
        if (existing.ws !== state.activeWs) switchWorkspace(existing.ws);
        setFocus(existing.id);
        commit();
        return state.windows[existing.id] as WmWindow;
      }
    }
    return spawn(appId);
  }

  function removeWindowNow(id: string): void {
    const win = state.windows[id];
    if (!win) return;
    const ws = win.ws;

    if (!win.floating) removeFromTiling(ws, id);
    state.windows = omit(state.windows, id);

    layoutWorkspace(ws);
    if (ws === state.activeWs && state.focusedId === null) {
      const rest = windowsOn(ws);
      if (rest.length) setFocus((rest[rest.length - 1] as WmWindow).id);
    }
    commit();
  }

  function kill(id: string): void {
    const win = state.windows[id];
    if (!win || win.dying) return;
    updateWindow(id, { dying: true });
    if (state.focusedId === id) setFocus(null);
    commit();
    setTimeout(() => removeWindowNow(id), getAnimMs());
  }

  function toggleFloat(id: string): void {
    const win = state.windows[id];
    if (!win || win.fullscreen) return;

    if (!win.floating) {
      removeFromTiling(win.ws, id);
      updateWindow(id, { floating: true });
    } else {
      updateWindow(id, { floating: false });
      insertIntoTiling(win.ws, id, state.focusedId);
    }
    bumpZ(id);
    layoutWorkspace(win.ws);
    commit();
  }

  function toggleFullscreen(id: string): void {
    const win = state.windows[id];
    if (!win) return;
    updateWindow(id, { fullscreen: !win.fullscreen });
    layoutWorkspace(win.ws);
    commit();
  }

  function switchWorkspace(n: number): void {
    if (n < 0 || n >= WORKSPACE_COUNT || n === state.activeWs) return;
    state.activeWs = n;
    layoutWorkspace(n);
    const rest = windowsOn(n);
    setFocus(rest.length ? (rest[rest.length - 1] as WmWindow).id : null);
    commit();
  }

  function moveToWorkspace(id: string, n: number): void {
    const win = state.windows[id];
    if (!win || n < 0 || n >= WORKSPACE_COUNT || n === win.ws) return;
    const oldWs = win.ws;
    const wasFloating = win.floating;

    if (!wasFloating) removeFromTiling(oldWs, id);
    updateWindow(id, { ws: n, fullscreen: false });
    if (!wasFloating) insertIntoTiling(n, id, null);

    layoutWorkspace(oldWs);
    layoutWorkspace(n);

    if (state.focusedId === id) {
      const rest = windowsOn(oldWs);
      setFocus(rest.length ? (rest[rest.length - 1] as WmWindow).id : null);
    }
    commit();
  }

  function cycleFocus(): void {
    const list = windowsOn(state.activeWs);
    if (list.length < 2) return;
    const i = list.findIndex((w) => w.id === state.focusedId);
    const next = list[(i + 1) % list.length] as WmWindow;
    setFocus(next.id);
    commit();
  }

  function focusDir(dir: Direction): void {
    if (!state.focusedId) return;
    const targetId = findInDirection(rectItemsOn(state.activeWs), state.focusedId, dir);
    if (targetId) {
      setFocus(targetId);
      commit();
    }
  }

  function swapDir(dir: Direction): void {
    if (!state.focusedId) return;
    const focusedId = state.focusedId;
    const tiledItems = rectItemsOn(state.activeWs).filter(
      (item) => !state.windows[item.id]?.floating,
    );
    const targetId = findInDirection(tiledItems, focusedId, dir);
    if (!targetId) return;

    const config = getConfig();
    const wsState = state.workspaces[state.activeWs] as WorkspaceState;

    if (config.general.layout === "master") {
      const order = wsState.masterOrder;
      const ia = order.indexOf(focusedId);
      const ib = order.indexOf(targetId);
      if (ia === -1 || ib === -1) return;
      [order[ia], order[ib]] = [order[ib] as string, order[ia] as string];
    } else {
      const leafA = state.leaves[focusedId];
      const leafB = state.leaves[targetId];
      if (!leafA || !leafB) return;
      leafA.id = targetId;
      leafB.id = focusedId;
      state.leaves = { ...state.leaves, [focusedId]: leafB, [targetId]: leafA };
    }
    layoutWorkspace(state.activeWs);
    commit();
  }

  function resizeDir(dir: Direction): void {
    const win = state.focusedId ? state.windows[state.focusedId] : null;
    if (!win) return;

    if (win.floating) {
      const f = win.frect;
      const dx = dir === "l" ? -FLOAT_RESIZE_STEP : dir === "r" ? FLOAT_RESIZE_STEP : 0;
      const dy = dir === "u" ? -FLOAT_RESIZE_STEP : dir === "d" ? FLOAT_RESIZE_STEP : 0;
      const next: Rect = {
        ...f,
        w: Math.max(MIN_FLOAT_W, f.w + dx),
        h: Math.max(MIN_FLOAT_H, f.h + dy),
      };
      updateWindow(win.id, { frect: next, rect: next });
      commit();
      return;
    }

    const config = getConfig();
    const wsState = state.workspaces[win.ws] as WorkspaceState;
    const axis: SplitDir = dir === "l" || dir === "r" ? "h" : "v";
    const grows = dir === "r" || dir === "d";

    if (config.general.layout === "master") {
      if (axis !== "h") return; // no per-stack-item resize under master, matches prototype scope
      wsState.masterRatio = clampMasterRatio(
        wsState.masterRatio + (grows ? RESIZE_STEP : -RESIZE_STEP),
      );
    } else {
      const leaf = state.leaves[win.id];
      if (!leaf) return;
      const split = findResizableAncestor(leaf, axis);
      if (!split) return;
      split.ratio = clampRatio(split.ratio + (grows ? RESIZE_STEP : -RESIZE_STEP));
    }
    layoutWorkspace(win.ws);
    commit();
  }

  function setDocTitle(id: string, docTitle: string | null): void {
    if (!state.windows[id]) return;
    updateWindow(id, { docTitle });
    commit();
  }

  function setFloatRect(id: string, rect: Rect): void {
    const win = state.windows[id];
    if (!win || !win.floating) return;
    updateWindow(id, { frect: rect, rect });
    commit();
  }

  function reflow(): void {
    for (let i = 0; i < WORKSPACE_COUNT; i++) layoutWorkspace(i);
    commit();
  }

  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    spawn,
    openApp,
    kill,
    focus: (id: string | null) => {
      setFocus(id);
      commit();
    },
    toggleFloat,
    toggleFullscreen,
    switchWorkspace,
    moveToWorkspace,
    cycleFocus,
    focusDir,
    swapDir,
    resizeDir,
    setDocTitle,
    setFloatRect,
    reflow,
  };
}

export type WmStore = ReturnType<typeof createWmStore>;

export const wmStore = createWmStore(() => configStore.getSnapshot().config);
