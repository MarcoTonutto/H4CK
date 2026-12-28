import { useState, type FormEvent } from "react";
import { accountEmailAction } from "../api/client";
import { BusyLabel } from "./Loading";
import { PasswordField } from "./PasswordField";
import styles from "./AuthPanel.module.css";

export interface EmailLink {
  action: "confirm-email" | "reset-password";
  token: string;
}

export function readEmailLink(): EmailLink | null {
  const hash = window.location.hash.slice(1);
  const separator = hash.indexOf("=");
  if (separator < 0) return null;
  const action = hash.slice(0, separator);
  if (action !== "confirm-email" && action !== "reset-password") return null;
  let token = hash.slice(separator + 1);
  try {
    token = decodeURIComponent(token);
  } catch {
    token = "";
  }
  return { action, token };
}

export function EmailLinkPanel({ link }: { link: EmailLink }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const confirming = link.action === "confirm-email";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = confirming
        ? await accountEmailAction("email/confirm", { token: link.token })
        : await accountEmailAction("password/reset", {
            token: link.token,
            password,
          });
      setPassword("");
      setSuccess(result.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not complete this action.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Future Hackers</p>
        <h1 className={styles.title}>
          {confirming ? "Confirm your email" : "Choose a new password"}
        </h1>
        {success ? (
          <p className={styles.notice} role="status">
            {success}
          </p>
        ) : (
          <form className={styles.form} onSubmit={(e) => void onSubmit(e)}>
            <p className={styles.sub}>
              {confirming
                ? "Confirm your email address to access your account."
                : "Enter a new password with 8 to 128 characters."}
            </p>
            {!confirming ? (
              <PasswordField
                label="New password"
                labelClassName={styles.label}
                className={styles.input}
                name="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
              />
            ) : null}
            {error ? (
              <p className={styles.error} role="alert">
                {error}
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
                idle={confirming ? "Confirm email" : "Change password"}
                pending="Working…"
              />
            </button>
          </form>
        )}
        <button
          type="button"
          className={styles.switch}
          disabled={busy}
          onClick={() => window.location.assign("/")}
        >
          {success ? "Continue to log in" : "Back to log in"}
        </button>
      </div>
    </div>
  );
}
