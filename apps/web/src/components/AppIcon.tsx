import type { OsAppId } from "@h4ck/shared";
import { appIconSrc } from "../lib/appIcons";
import styles from "./AppIcon.module.css";

interface AppIconProps {
  id: OsAppId;
  name: string;
  label: string;
  onOpen: (id: OsAppId) => void;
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
      <span className={styles.glyphFrame} aria-hidden="true">
        <img
          className={styles.glyph}
          src={appIconSrc(id)}
          alt=""
          width={128}
          height={128}
          decoding="sync"
          fetchPriority="high"
          draggable={false}
        />
      </span>
      <span className={styles.name}>{name}</span>
      <span className={styles.meta}>{label}</span>
    </button>
  );
}
