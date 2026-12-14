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
  const [acceptLegal, setAcceptLegal] = useState(false);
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
        const { user } = await login({
          email: email.trim(),
          password,
        });
        onAuthed(user);
      } else {
        if (!acceptLegal) {
          setError(
            "Confirm that you are at least 16 and that you accept the Terms and Privacy Policy.",
          );
          return;
        }
        const { user } = await register({
          email: email.trim(),
          password,
          inviteCode: inviteCode.trim() || undefined,
          acceptLegal: true,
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
              ? "New accounts need a one-time invite code. Your public name comes after the OS boots."
              : "Sign up with email and password. Your public name comes after the OS boots."}
        </p>

        <form className={styles.form} onSubmit={(e) => void onSubmit(e)}>
          <label className={styles.label}>
            Email
            <input
              className={styles.input}
              type="email"
              name="email"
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
              name="password"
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
          {mode === "register" ? (
            <div className={styles.legalCheck}>
              <input
                id="accept-legal"
                className={styles.checkbox}
                type="checkbox"
                checked={acceptLegal}
                onChange={(e) => setAcceptLegal(e.target.checked)}
                disabled={busy}
                required
              />
              <label className={styles.legalLabel} htmlFor="accept-legal">
                I am at least 16 years old and I accept the{" "}
                <a href="/terms">Terms</a> and{" "}
                <a href="/privacy">Privacy Policy</a>
              </label>
            </div>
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

        <p className={styles.legalLinks}>
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms of Use</a>
        </p>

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
