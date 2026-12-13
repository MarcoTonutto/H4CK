import { useEffect, useState, type FormEvent } from "react";
import type { AuthUserPublic, RegistrationMode } from "@h4ck/shared";
import { fetchRegistrationMode, login, register } from "../api/client";
import { BusyLabel } from "./Loading";
import styles from "./AuthPanel.module.css";

interface AuthPanelProps {
  onAuthed: (user: AuthUserPublic) => void;
}

export function AuthPanel({ onAuthed }: AuthPanelProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [registrationMode, setRegistrationMode] =
    useState<RegistrationMode>("invite");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchRegistrationMode()
      .then((result) => {
        if (!cancelled) setRegistrationMode(result.registrationMode);
      })
      .catch(() => {
        /* Safer default: keep invite required until the server answers. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        const { user } = await login({ email, password });
        onAuthed(user);
      } else {
        const { user } = await register({
          email,
          password,
          inviteCode: inviteCode.trim() || undefined,
        });
        onAuthed(user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Auth failed");
    } finally {
      setBusy(false);
    }
  }

  const inviteRequired = registrationMode === "invite";

  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Future Hackers</p>
        <h1 className={styles.title}>
          {mode === "login" ? "Sign in to your OS" : "Create your OS account"}
        </h1>
        <p className={styles.sub}>
          {mode === "login"
            ? "Sign in with email and password."
            : inviteRequired
              ? "New accounts need a one-time invite code."
              : "Sign up with email and password."}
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
          {mode === "register" ? (
            <label className={styles.label}>
              Invite code
              <input
                className={`${styles.input} ${styles.inviteInput}`}
                type="text"
                name="inviteCode"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                required={inviteRequired}
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                disabled={busy}
                inputMode="text"
              />
            </label>
          ) : null}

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
