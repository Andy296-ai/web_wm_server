import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { StreamLanguage, type LanguageSupport } from "@codemirror/language";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { EditorState, type Extension } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { keymap } from "@codemirror/view";
import { basicSetup, EditorView } from "codemirror";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { editorStore, type EditorTab } from "./editorStore";

/** SPEC: "js/ts/json/markdown + webos.conf as ini" — CodeMirror ships no Hyprland-conf grammar,
 * so `.conf` (webos.conf included) uses the closest legacy mode, `properties` (ini-like
 * key=value + # comments). See docs/decisions.md. */
function languageFor(filePath: string): Extension | LanguageSupport | null {
  const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "js":
    case "jsx":
    case "mjs":
    case "cjs":
      return javascript();
    case "ts":
    case "tsx":
      return javascript({ typescript: true, jsx: ext === "tsx" });
    case "json":
      return json();
    case "md":
    case "markdown":
      return markdown();
    case "html":
    case "htm":
      return html();
    case "css":
      return css();
    case "conf":
    case "ini":
      return StreamLanguage.define(properties);
    default:
      return null;
  }
}

function useEditorState() {
  return useSyncExternalStore(editorStore.subscribe, editorStore.getSnapshot);
}

export function Editor() {
  const state = useEditorState();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const activeTab = state.tabs.find((t) => t.id === state.activeId) ?? null;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const view = new EditorView({ parent: host });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Recreates the view's EditorState when the active tab (or its loading-finished transition)
  // changes — deliberately NOT depending on tab.text, or every keystroke would reset the doc
  // and fight the user's own typing.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeTab || activeTab.loading) return;
    const lang = languageFor(activeTab.path);
    const extensions: Extension[] = [
      basicSetup,
      oneDark,
      keymap.of([
        {
          key: "Mod-s",
          run: () => {
            void editorStore.save(activeTab.id);
            return true;
          },
        },
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) editorStore.setText(activeTab.id, update.state.doc.toString());
      }),
    ];
    if (lang) extensions.push(lang);
    view.setState(EditorState.create({ doc: activeTab.text, extensions }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab?.id, activeTab?.loading]);

  const dirty = activeTab ? activeTab.text !== activeTab.originalText : false;

  return (
    <div className="editor">
      <div className="e-tabs">
        {state.tabs.map((tab) => (
          <EditorTabButton key={tab.id} tab={tab} active={tab.id === state.activeId} />
        ))}
        {state.tabs.length === 0 && <span className="e-empty">Нет открытых файлов</span>}
      </div>
      <div className="e-body">
        {activeTab?.error ? (
          <div className="e-error">
            Не удалось открыть «{activeTab.path}»: {activeTab.error}
          </div>
        ) : (
          <div ref={hostRef} className="e-cm" onKeyDown={(e) => e.stopPropagation()} />
        )}
      </div>
      <div className="e-bar">
        <span className="st">{activeTab ? activeTab.path : ""}</span>
        <span className="st">{dirty ? "изменено" : activeTab ? "сохранено" : ""}</span>
        <button
          className="btn acc"
          disabled={!activeTab}
          onClick={() => activeTab && void editorStore.save(activeTab.id)}
        >
          Сохранить ⏎
        </button>
      </div>
    </div>
  );
}

function EditorTabButton({ tab, active }: { tab: EditorTab; active: boolean }) {
  const dirty = tab.text !== tab.originalText;
  return (
    <div className={"e-tab" + (active ? " act" : "")} onClick={() => editorStore.setActive(tab.id)}>
      <span>
        {tab.path.split("/").pop()}
        {dirty ? " •" : ""}
      </span>
      <button
        className="e-tab-close"
        onClick={(e) => {
          e.stopPropagation();
          editorStore.closeTab(tab.id);
        }}
      >
        ×
      </button>
    </div>
  );
}
