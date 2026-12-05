import type { ReactNode } from "react";
import { BusyLabel } from "../../components/Loading";
import styles from "../UserFaces.module.css";

export type ProfileActionTone = "accent" | "neutral" | "active";

export interface ProfileActionButtonProps {
  label: string;
  icon: ReactNode;
  /** Active / already-added look (friend or target on list). */
  active?: boolean;
  disabled?: boolean;
  busy?: boolean;
  busyLabel?: string;
  /** Shown on hover / long-press via native title + aria-description. */
  title?: string;
  onClick?: () => void;
  "aria-label"?: string;
}

/**
 * Uniform UserFaces profile action control: icon + label, shared size/shape.
 */
export function ProfileActionButton({
  label,
  icon,
  active = false,
  disabled = false,
  busy = false,
  busyLabel = "Working…",
  title,
  onClick,
  "aria-label": ariaLabel,
}: ProfileActionButtonProps) {
  const tone: ProfileActionTone = active
    ? "active"
    : label === "Hack" && !disabled
      ? "accent"
      : "neutral";

  return (
    <button
      type="button"
      className={styles.profileActionBtn}
      data-tone={tone}
      data-active={active ? "true" : "false"}
      disabled={disabled || busy}
      title={title}
      aria-label={ariaLabel ?? label}
      aria-description={title}
      aria-busy={busy || undefined}
      onClick={onClick}
    >
      <span className={styles.profileActionIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={styles.profileActionLabel}>
        <BusyLabel busy={busy} idle={label} pending={busyLabel} />
      </span>
    </button>
  );
}

export { messageActionDisabledReason } from "../../lib/userfacesMessageAction";
