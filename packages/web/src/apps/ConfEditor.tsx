import { DEFAULT_CONF } from "@webos-tide/shared";
import { useEffect, useRef, useState } from "react";
import { notify } from "../components/notifications";
import { configStore } from "../config/configStore";
import { wmStore } from "../wm/store";

export function ConfEditor({ windowId }: { windowId: string }) {
  const [text, setText] = useState(() => configStore.getSnapshot().text);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    wmStore.setDocTitle(windowId, "webos.conf");
    return () => wmStore.setDocTitle(windowId, null);
  }, [windowId]);

  useEffect(
    () =>
      configStore.subscribe(() => {
        // Don't clobber the textarea while the user is actively editing it.
        if (document.activeElement === taRef.current) return;
        setText(configStore.getSnapshot().text);
      }),
    [],
  );

  async function apply(nextText: string): Promise<void> {
    const result = await configStore.applyText(nextText);
    if (result.ok) {
      setStatus({ ok: true, msg: "✓ применено · сохранено" });
      notify("Конфигурация", "webos.conf применён");
    } else {
      setStatus({ ok: false, msg: "✗ есть ошибки — см. уведомления" });
      result.errors
        .slice(0, 3)
        .forEach((e) => notify("Ошибка webos.conf", `строка ${e.line}: ${e.message}`, "err"));
    }
  }

  function reset(): void {
    setText(DEFAULT_CONF);
    void apply(DEFAULT_CONF);
  }

  return (
    <div className="confed">
      <textarea
        ref={taRef}
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            void apply(text);
          }
        }}
      />
      <div className="conf-bar">
        <span className={"st" + (status ? (status.ok ? " ok" : " bad") : "")}>
          {status?.msg ?? "готов · Ctrl+S — применить"}
        </span>
        <button className="btn" onClick={reset}>
          Сброс
        </button>
        <button className="btn acc" onClick={() => void apply(text)}>
          Применить ⏎
        </button>
      </div>
    </div>
  );
}
