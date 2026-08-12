import { useEffect, useState } from "react";
import { SHARED_PACKAGE_NAME } from "@webos-tide/shared";

export function App() {
  const [health, setHealth] = useState<string>("…");

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data: { ok: boolean }) => setHealth(data.ok ? "ok" : "error"))
      .catch(() => setHealth("unreachable"));
  }, []);

  return (
    <div style={{ padding: 24, fontFamily: "sans-serif", color: "#dce8e6", background: "#0a1014" }}>
      <h1>webOS «Tide» — этап 0</h1>
      <p>shared: {SHARED_PACKAGE_NAME}</p>
      <p>server health: {health}</p>
    </div>
  );
}
