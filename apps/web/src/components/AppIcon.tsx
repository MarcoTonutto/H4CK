import type { StubAppId } from "@h4ck/shared";
import styles from "./AppIcon.module.css";

interface AppIconProps {
  id: StubAppId;
  name: string;
  label: string;
  onOpen: (id: StubAppId) => void;
}

export function AppIcon({ id, name, label, onOpen }: AppIconProps) {
  return (
    <button
      type="button"
      className={styles.icon}
      data-app={id}
      onClick={() => onOpen(id)}
      aria-label={`Open ${name}`}
    >
      <span className={styles.glyph} aria-hidden="true">
        {name.slice(0, 2).toUpperCase()}
      </span>
      <span className={styles.name}>{name}</span>
      <span className={styles.meta}>{label}</span>
    </button>
  );
}
