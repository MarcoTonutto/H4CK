import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { useOpenUserFacesProfile } from "../lib/userFacesNavigation";
import styles from "./PlayerName.module.css";

/**
 * Clickable player nick → opens that person's UserFaces public profile.
 * Use only for known player (or UserFaces-backed) nicks, not company/nation labels.
 * Rendered as a focusable span so it can sit inside other buttons (lists, trays).
 */
export function PlayerName({
  nick,
  prefix = "",
  className,
  children,
}: {
  nick: string;
  /** Optional prefix rendered before the bold name (e.g. "@"). */
  prefix?: string;
  className?: string;
  /** Override visible label; defaults to nick. */
  children?: ReactNode;
}) {
  const openProfile = useOpenUserFacesProfile();
  const trimmed = nick.trim();
  if (!trimmed) {
    return children != null ? <>{children}</> : null;
  }

  function activate(event: MouseEvent | KeyboardEvent) {
    event.preventDefault();
    event.stopPropagation();
    openProfile(trimmed);
  }

  return (
    <span
      role="link"
      tabIndex={0}
      className={styles.link}
      onClick={activate}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          activate(event);
        }
      }}
      aria-label={`Open UserFaces profile for ${trimmed}`}
      title={`Open @${trimmed}`}
    >
      {prefix ? <span className={styles.prefix}>{prefix}</span> : null}
      <strong className={`${styles.name}${className ? ` ${className}` : ""}`}>
        {children ?? trimmed}
      </strong>
    </span>
  );
}
