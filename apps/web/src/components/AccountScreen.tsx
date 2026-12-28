import { useState, type FormEvent } from "react";
import {
  ACCOUNT_DELETE_CONFIRM_PHRASE,
  LEGAL_CONTACT_EMAIL,
  LEGAL_CONTROLLER_NAME,
} from "@h4ck/shared";
import { deleteMyAccount } from "../api/client";
import { PasswordField } from "./PasswordField";
import type { LegalKind } from "./LegalDocument";
import styles from "./AccountScreen.module.css";

interface AccountScreenProps {
  onClose: () => void;
  onOpenLegal: (kind: LegalKind) => void;
  onDeleted: () => void;
}

export function AccountScreen({
  onClose,
  onOpenLegal,
  onDeleted,
}: AccountScreenProps) {
  const [password, setPassword] = useState("");
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onDelete(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteMyAccount({ password, confirmPhrase: phrase });
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not close the account");
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Home
        </button>
        <h1 className={styles.title}>Account</h1>
      </header>
      <div className={styles.body}>
        <p className={styles.lead}>
          Privacy Policy and Terms of Use for this public alpha. The operator
          is {LEGAL_CONTROLLER_NAME}.
        </p>
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => onOpenLegal("privacy")}
        >
          Privacy Policy
        </button>
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => onOpenLegal("terms")}
        >
          Terms of Use
        </button>
        <section className={styles.note}>
          <h2 className={styles.noteTitle}>Lost password</h2>
          <p>
            Use "Forgot your password?" on the sign-in screen to receive a
            password reset link at your email address. You can also write to{" "}
            {LEGAL_CONTACT_EMAIL} and ask {LEGAL_CONTROLLER_NAME} to set a new
            password by hand. That contact address is a placeholder until a
            real inbox is published.
          </p>
        </section>
        <section className={styles.danger}>
          <h2 className={styles.noteTitle}>Delete my account</h2>
          <p>
            This closes the account. Your email, password, avatar, and profile
            text are removed. Other players no longer see this account. Chat
            and game history stay on the closed row. If you own a company and someone else
            works there, the longest serving coworker becomes the owner. If you
            are alone, the company closes and shareholders are refunded. If you
            lead a syndicate, leadership passes to the Vice or to an active
            member, unless a group attack is in preparation. In that case
            deletion waits.
          </p>
          <form className={styles.form} onSubmit={(event) => void onDelete(event)}>
            <PasswordField
              label="Password"
              labelClassName={styles.label}
              className={styles.input}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              disabled={busy}
            />
            <label className={styles.label}>
              Type {ACCOUNT_DELETE_CONFIRM_PHRASE}
              <input
                className={styles.input}
                type="text"
                autoComplete="off"
                value={phrase}
                onChange={(event) => setPhrase(event.target.value)}
                required
                disabled={busy}
                aria-label="Confirm delete phrase"
              />
            </label>
            {error ? <p className={styles.error}>{error}</p> : null}
            <button className={styles.delete} type="submit" disabled={busy}>
              {busy ? "Closing account..." : "Delete my account"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
