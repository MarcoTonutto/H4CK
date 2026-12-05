import type { ReactNode } from "react";

/**
 * Shared bold wrapper for player nicks and target labels across the OS UI.
 * Keep entity identity visually consistent (lists, logs, chat, profiles).
 */
export function EntityName({
  children,
  className,
  prefix = "",
}: {
  children: ReactNode;
  className?: string;
  /** Optional prefix rendered outside the bold name (e.g. "@"). */
  prefix?: string;
}) {
  if (prefix) {
    return (
      <>
        {prefix}
        <strong className={className}>{children}</strong>
      </>
    );
  }
  return <strong className={className}>{children}</strong>;
}
