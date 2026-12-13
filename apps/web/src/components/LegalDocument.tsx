import {
  privacyPolicySections,
  termsOfUseSections,
  LEGAL_CONTROLLER_NAME,
  LEGAL_PRIVACY_VERSION,
  LEGAL_TERMS_VERSION,
  type LegalSection,
} from "@h4ck/shared";
import styles from "./LegalDocument.module.css";

export type LegalKind = "privacy" | "terms";

interface LegalDocumentProps {
  kind: LegalKind;
  onBack: () => void;
  backLabel?: string;
}

function sectionsFor(kind: LegalKind): LegalSection[] {
  return kind === "privacy" ? privacyPolicySections() : termsOfUseSections();
}

export function LegalDocument({
  kind,
  onBack,
  backLabel = "Back",
}: LegalDocumentProps) {
  const title = kind === "privacy" ? "Privacy Policy" : "Terms of Use";
  const version =
    kind === "privacy" ? LEGAL_PRIVACY_VERSION : LEGAL_TERMS_VERSION;
  const sections = sectionsFor(kind);
  const otherHref = kind === "privacy" ? "/terms" : "/privacy";
  const otherLabel = kind === "privacy" ? "Terms of Use" : "Privacy Policy";

  return (
    <article className={styles.page} data-legal={kind}>
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onBack}>
          {backLabel}
        </button>
        <p className={styles.eyebrow}>Future Hackers</p>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.meta}>
          Version {version}. Operator: {LEGAL_CONTROLLER_NAME}.
        </p>
      </header>
      <div className={styles.body}>
        {sections.map((section) => (
          <section key={section.id} className={styles.section} id={section.id}>
            <h2 className={styles.heading}>{section.heading}</h2>
            {section.paragraphs?.map((paragraph) => (
              <p key={paragraph} className={styles.p}>
                {paragraph}
              </p>
            ))}
            {section.bullets ? (
              <ul className={styles.list}>
                {section.bullets.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
        <p className={styles.cross}>
          <a className={styles.crossLink} href={otherHref}>
            {otherLabel}
          </a>
        </p>
      </div>
    </article>
  );
}
