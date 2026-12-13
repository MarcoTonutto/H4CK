import { LEGAL_CONTACT_EMAIL } from "@h4ck/shared";
import styles from "./AlphaWelcome.module.css";

interface AlphaWelcomeProps {
  busy: boolean;
  onDismiss: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
}

export function AlphaWelcome({
  busy,
  onDismiss,
  onOpenPrivacy,
  onOpenTerms,
}: AlphaWelcomeProps) {
  return (
    <section className={styles.banner} aria-label="Welcome">
      <h2 className={styles.title}>Welcome</h2>
      <p className={styles.text}>
        This is a public alpha of Future Hackers. People you do not know can
        join when they have an invite. The game can break, and game data can
        disappear.
      </p>
      <p className={styles.text}>
        If something is wrong, or if someone breaks the rules, use Report in
        UserFaces. You can also write to {LEGAL_CONTACT_EMAIL}. That address
        is a placeholder until a real inbox is published. It is printed on the
        Privacy Policy.
      </p>
      <div className={styles.actions}>
        <button type="button" className={styles.textButton} onClick={onOpenPrivacy}>
          Privacy Policy
        </button>
        <button type="button" className={styles.textButton} onClick={onOpenTerms}>
          Terms of Use
        </button>
        <button
          type="button"
          className={styles.dismiss}
          onClick={onDismiss}
          disabled={busy}
        >
          {busy ? "Saving…" : "Got it"}
        </button>
      </div>
    </section>
  );
}
