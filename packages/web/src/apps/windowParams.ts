/**
 * Extra per-window arguments the WM store itself doesn't know about — which file a PDF/media/
 * photo viewer was opened for, or which directory a "open terminal here" window should start
 * in. Keyed by window id, set right after `wmStore.spawn()` returns (synchronously, before the
 * new window's content even renders), read by that window's content component on mount.
 */
export interface WindowParams {
  filePath?: string;
  cwd?: string;
}

const params = new Map<string, WindowParams>();

export function setWindowParams(windowId: string, p: WindowParams): void {
  params.set(windowId, p);
}

export function getWindowParams(windowId: string): WindowParams | undefined {
  return params.get(windowId);
}
