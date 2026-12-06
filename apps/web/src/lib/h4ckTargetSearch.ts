import type { HackTargetCategory } from "@h4ck/shared";

/** Trimmed query used for H4CK target search requests. */
export function normalizeTargetSearchQuery(raw: string): string {
  return raw.trim();
}

/** Person and company require a non-empty query; nations list without one. */
export function targetSearchNeedsQuery(category: HackTargetCategory): boolean {
  return category === "person" || category === "company";
}

/**
 * Whether the client should call GET /api/h4ck/targets for the text/list pane.
 * Empty person/company queries must not fetch (server returns []).
 */
export function shouldFetchTargetSearch(opts: {
  category: HackTargetCategory;
  query: string;
}): boolean {
  const q = normalizeTargetSearchQuery(opts.query);
  if (targetSearchNeedsQuery(opts.category)) {
    return q.length >= 1;
  }
  return true;
}

/**
 * Match mode for person search (players + NPCs): substring contains, not prefix.
 * Server SQL must use `%query%` on both NPC labels and player nicks.
 */
export function personTargetSearchMatchMode(): "contains" {
  return "contains";
}
