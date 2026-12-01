import { useState, type FormEvent } from "react";
import type { AuthUserPublic } from "@h4ck/shared";
import { login, register } from "../api/client";
import { BusyLabel } from "./Loading";
import styles from "./AuthPanel.module.css";

interface AuthPanelProps {
  onAuthed: (user: AuthUserPublic) => void;
}

export function AuthPanel({ onAuthed }: AuthPanelProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const action = mode === "login" ? login : register;
      const { user } = await action({ email, password });
      onAuthed(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Auth failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Future Hackers</p>
        <h1 className={styles.title}>Sign in to your OS</h1>
        <p className={styles.sub}>
          Email + password stub. Google / Apple hooks land later.
        </p>

        <form className={styles.form} onSubmit={onSubmit}>
          <label className={styles.label}>
            Email
            <input
              className={styles.input}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className={styles.label}>
            Password
            <input
              className={styles.input}
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
            />
          </label>

          {error ? <p className={styles.error}>{error}</p> : null}

          <button
            className={styles.submit}
            type="submit"
            disabled={busy}
            aria-busy={busy}
          >
            <BusyLabel
              busy={busy}
              idle={mode === "login" ? "Log in" : "Create account"}
              pending="Working…"
            />
          </button>
        </form>

        <button
          type="button"
          className={styles.switch}
          disabled={busy}
          onClick={() =>
            setMode((m) => (m === "login" ? "register" : "login"))
          }
        >
          {mode === "login"
            ? "Need an account? Register"
            : "Already registered? Log in"}
        </button>
      </div>
    </div>
  );
}
