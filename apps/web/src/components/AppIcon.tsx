import { useSyncExternalStore } from "react";
import type { OsAppId } from "@h4ck/shared";
import {
  appIconSrc,
  getAppIconCacheVersion,
  subscribeAppIconCache,
} from "../lib/appIcons";
import styles from "./AppIcon.module.css";

interface AppIconProps {
  id: OsAppId;
  name: string;
  label: string;
  onOpen: (id: OsAppId) => void;
  disabled?: boolean;
  disabledReason?: string;
  /** When false, parent owns open (e.g. drag-and-drop home grid). */
  openOnClick?: boolean;
}

export function AppIcon({
  id,
  name,
  label,
  onOpen,
  disabled = false,
  disabledReason,
  openOnClick = true,
}: AppIconProps) {
  // Re-render when boot preload swaps path → sticky blob URL.
  useSyncExternalStore(
    subscribeAppIconCache,
    getAppIconCacheVersion,
    getAppIconCacheVersion,
  );
  const src = appIconSrc(id);

  return (
    <button
      type="button"
      className={styles.icon}
      data-app={id}
      data-disabled={disabled ? "true" : "false"}
      disabled={disabled}
      title={disabled ? disabledReason : undefined}
      onClick={() => {
        if (!openOnClick || disabled) return;
        onOpen(id);
      }}
      aria-label={
        disabled
          ? `${name} unavailable${disabledReason ? ` - ${disabledReason}` : ""}`
          : `Open ${name}`
      }
    >
      <span className={styles.glyphFrame} aria-hidden="true">
        <img
          className={styles.glyph}
          src={src}
          alt=""
          width={128}
          height={128}
          decoding="async"
          loading="eager"
          fetchPriority="high"
          draggable={false}
        />
      </span>
      <span className={styles.name}>{name}</span>
      <span className={styles.meta}>{label}</span>
    </button>
  );
}
