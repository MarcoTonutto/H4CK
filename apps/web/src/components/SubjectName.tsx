import type { ReactNode } from "react";
import { EntityName } from "./EntityName";
import { PlayerName } from "./PlayerName";

/**
 * Target / data-subject label: clickable when the subject is a player,
 * bold-only {@link EntityName} otherwise (NPC, company, nation).
 */
export function SubjectName({
  label,
  kind,
  className,
  prefix = "",
}: {
  label: string;
  kind?: string | null;
  className?: string;
  prefix?: string;
}): ReactNode {
  if (kind === "player") {
    return <PlayerName nick={label} prefix={prefix} className={className} />;
  }
  return (
    <EntityName prefix={prefix} className={className}>
      {label}
    </EntityName>
  );
}
