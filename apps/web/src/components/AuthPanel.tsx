import { useState, type FormEvent } from "react";
import type { AuthUserPublic } from "@h4ck/shared";
import { login } from "../api/client";
import { BusyLabel } from "./Loading";
import styles from "./AuthPanel.module.css";

interface AuthPanelProps {
  onAuthed: (user: AuthUserPublic) => void;
  onStartFirstInstall: () => void;
}

export function AuthPanel({ onAuthed, onStartFirstInstall }: AuthPanelProps) {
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
      const { user } = await login({ email, password });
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
        <p className={styles.sub}>Sign in with email and password.</p>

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
              autoComplete="current-password"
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
            <BusyLabel busy={busy} idle="Log in" pending="Working…" />
          </button>
        </form>

        <p className={styles.legalLinks}>
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms of Use</a>
        </p>

        <button
          type="button"
          className={styles.switch}
          disabled={busy}
          onClick={onStartFirstInstall}
        >
          Need an account? First installation
        </button>
      </div>
    </div>
  );
}
