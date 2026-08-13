import { useEffect, useState, useSyncExternalStore } from "react";
import { dismiss, notifStore, type Notif } from "./notifications";

function NotifItem({ n }: { n: Notif }) {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const className = ["notif", entered && "in", n.tone !== "ok" && n.tone].filter(Boolean).join(" ");
  return (
    <div className={className} onClick={() => dismiss(n.id)}>
      <b>{n.title}</b>
      <span>{n.body}</span>
    </div>
  );
}

export function Notifications() {
  const list = useSyncExternalStore(notifStore.subscribe, notifStore.getSnapshot);
  return (
    <div id="notifs">
      {list.map((n) => (
        <NotifItem key={n.id} n={n} />
      ))}
    </div>
  );
}
