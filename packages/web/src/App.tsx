import { useEffect, useState, type FormEvent } from "react";
import { TerminalWindow } from "./terminal/Terminal";

/**
 * Temporary stage-2 scaffold: just enough auth UI to reach an authenticated session and
 * manually verify the terminal end to end. Gets replaced by the real boot/login screen and
 * window manager in stage 3.
 */
export function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/config", { credentials: "include" })
      .then((res) => setAuthed(res.ok))
      .catch(() => setAuthed(false));
  }, []);

  async function login(e: FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ password }),
    });
    if (res.ok) setAuthed(true);
    else setError("неверный пароль");
  }

  if (authed === null) return null;

  if (!authed) {
    return (
      <div
        style={{
          height: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0a1014",
          fontFamily: "sans-serif",
        }}
      >
        <form onSubmit={login} style={{ display: "flex", gap: 8 }}>
          <input
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="пароль"
            style={{ padding: 8 }}
          />
          <button type="submit" style={{ padding: 8 }}>
            Войти
          </button>
          {error && <span style={{ color: "#ff6b6b" }}>{error}</span>}
        </form>
      </div>
    );
  }

  return (
    <div style={{ height: "100vh", width: "100vw", background: "#0a1014" }}>
      <TerminalWindow />
    </div>
  );
}
