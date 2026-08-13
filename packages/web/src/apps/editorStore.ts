import { notify } from "../components/notifications";
import { readFileText, writeFileText } from "../lib/fsApi";
import { createStore } from "../lib/store";

export interface EditorTab {
  id: string;
  path: string;
  text: string;
  originalText: string;
  loading: boolean;
  error: string | null;
}

export interface EditorState {
  tabs: EditorTab[];
  activeId: string | null;
}

const store = createStore<EditorState>({ tabs: [], activeId: null });

function updateTab(id: string, patch: Partial<EditorTab>): void {
  store.setState((s) => ({
    ...s,
    tabs: s.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  }));
}

/** Opens `relPath` in a new tab, or just focuses it if already open. */
async function openFile(relPath: string): Promise<void> {
  const existing = store.getSnapshot().tabs.find((t) => t.path === relPath);
  if (existing) {
    store.setState((s) => ({ ...s, activeId: existing.id }));
    return;
  }
  const id = crypto.randomUUID();
  const tab: EditorTab = {
    id,
    path: relPath,
    text: "",
    originalText: "",
    loading: true,
    error: null,
  };
  store.setState((s) => ({ tabs: [...s.tabs, tab], activeId: id }));
  try {
    const text = await readFileText(relPath);
    updateTab(id, { text, originalText: text, loading: false });
  } catch (err) {
    updateTab(id, { loading: false, error: err instanceof Error ? err.message : String(err) });
  }
}

function setText(id: string, text: string): void {
  updateTab(id, { text });
}

function closeTab(id: string): void {
  store.setState((s) => {
    const tabs = s.tabs.filter((t) => t.id !== id);
    const activeId = s.activeId === id ? (tabs[tabs.length - 1]?.id ?? null) : s.activeId;
    return { tabs, activeId };
  });
}

function setActive(id: string): void {
  store.setState((s) => ({ ...s, activeId: id }));
}

async function save(id: string): Promise<void> {
  const tab = store.getSnapshot().tabs.find((t) => t.id === id);
  if (!tab) return;
  try {
    await writeFileText(tab.path, tab.text);
    updateTab(id, { originalText: tab.text });
    notify("Редактор", `${tab.path} сохранён`);
  } catch (err) {
    notify(
      "Редактор",
      `Не удалось сохранить ${tab.path}: ${err instanceof Error ? err.message : err}`,
      "err",
    );
  }
}

export const editorStore = {
  getSnapshot: store.getSnapshot,
  subscribe: store.subscribe,
  openFile,
  setText,
  closeTab,
  setActive,
  save,
};
