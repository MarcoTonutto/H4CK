import { useEffect, useState, type FormEvent } from "react";
import type { AuthUserPublic, RegistrationMode } from "@h4ck/shared";
import {
  accountEmailAction,
  fetchRegistrationMode,
  login,
  register,
} from "../api/client";
import { BusyLabel } from "./Loading";
import { PasswordField } from "./PasswordField";
import styles from "./AuthPanel.module.css";

interface AuthPanelProps {
  onAuthed: (user: AuthUserPublic) => void;
}

type Mode = "login" | "register" | "forgot" | "resend";

const CONFIRMATION_REQUIRED = "Confirm your email address before logging in.";

export function AuthPanel({ onAuthed }: AuthPanelProps) {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [acceptLegal, setAcceptLegal] = useState(false);
  const [registrationMode, setRegistrationMode] =
    useState<RegistrationMode>("open");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchRegistrationMode()
      .then((result) => {
        if (!cancelled) setRegistrationMode(result.registrationMode);
      })
      .catch(() => {
        /* Default stays open until the server answers. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function changeMode(next: Mode) {
    setMode(next);
    setPassword("");
    setError(null);
    setNotice(null);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "login") {
        const { user } = await login({
          email: email.trim(),
          password,
        });
        onAuthed(user);
      } else if (mode === "register") {
        if (!acceptLegal) {
          setError(
            "Confirm that you are at least 16 and that you accept the Terms and Privacy Policy.",
          );
          return;
        }
        const result = await register({
          email: email.trim(),
          password,
          inviteCode: inviteCode.trim() || undefined,
          acceptLegal: true,
        });
        setPassword("");
        setMode("resend");
        setNotice(result.message);
      } else {
        const result = await accountEmailAction(
          mode === "forgot" ? "password/forgot" : "email/resend",
          { email: email.trim() },
        );
        setNotice(result.message);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Auth failed";
      if (mode === "login" && message === CONFIRMATION_REQUIRED) {
        setMode("resend");
        setPassword("");
        setNotice(message);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  const inviteRequired = registrationMode === "invite";
  const emailOnly = mode === "forgot" || mode === "resend";

  const title =
    mode === "login"
      ? "Sign in to your OS"
      : mode === "register"
        ? "Create your OS account"
        : mode === "forgot"
          ? "Reset your password"
          : "Confirm your email";

  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Future Hackers</p>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.sub}>
          {mode === "login"
            ? "Sign in with email and password."
            : mode === "forgot"
              ? "Enter your email address to receive a link to choose a new password."
              : mode === "resend"
                ? "Open the confirmation link sent to your email before logging in. You can request another link below."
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
          {!emailOnly ? (
            <PasswordField
              key={mode}
              label="Password"
              labelClassName={styles.label}
              className={styles.input}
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
          ) : null}
          {mode === "register" && inviteRequired ? (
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
                required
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

          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          ) : null}

          <button
            className={styles.submit}
            type="submit"
            disabled={busy}
            aria-busy={busy}
          >
            <BusyLabel
              busy={busy}
              idle={
                mode === "login"
                  ? "Log in"
                  : mode === "register"
                    ? "Create account"
                    : mode === "forgot"
                      ? "Send reset link"
                      : "Resend confirmation email"
              }
              pending="Working…"
            />
          </button>
        </form>

        {mode === "login" ? (
          <>
            <button
              type="button"
              className={styles.switch}
              disabled={busy}
              onClick={() => changeMode("forgot")}
            >
              Forgot your password?
            </button>
            <button
              type="button"
              className={styles.switch}
              disabled={busy}
              onClick={() => changeMode("resend")}
            >
              Resend confirmation email
            </button>
          </>
        ) : null}

        <p className={styles.legalLinks}>
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms of Use</a>
        </p>

        <button
          type="button"
          className={styles.switch}
          disabled={busy}
          onClick={() =>
            changeMode(mode === "login" ? "register" : "login")
          }
        >
          {mode === "login"
            ? "Need an account? Register"
            : emailOnly
              ? "Back to log in"
              : "Already registered? Log in"}
        </button>
      </div>
    </div>
  );
}
