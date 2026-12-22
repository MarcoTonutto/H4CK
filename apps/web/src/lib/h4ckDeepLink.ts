import type {
  HackTarget,
  HackTargetCategory,
  HackType,
  TargetKind,
} from "@h4ck/shared";

/** Prefill payload from UserFaces Hack (or similar) into H4CK. */
export interface H4ckDeepLinkTarget {
  targetId: string;
  targetKind: TargetKind;
  targetLabel: string;
  /** Optional action from Missions so H4CK opens on the asked job. */
  hackType?: HackType;
}

export function hackTargetCategoryForKind(
  kind: TargetKind,
): HackTargetCategory {
  if (kind === "state") return "nation";
  if (kind === "company") return "company";
  return "person";
}

/** Immediate target so the type step can render before search enrich. */
export function fallbackHackTargetFromDeepLink(
  link: H4ckDeepLinkTarget,
): HackTarget {
  return {
    id: link.targetId,
    kind: link.targetKind,
    label: link.targetLabel,
    hasUsableIntel: false,
    // Unknown until search enrich; type step treats missing as unprotected.
    // Enrich overwrites with server `protected` / `protectionReason`.
    protected: false,
    protectionReason: null,
  };
}

export function deepLinkSearchQuery(link: H4ckDeepLinkTarget): string {
  const category = hackTargetCategoryForKind(link.targetKind);
  if (category === "nation") return link.targetLabel;
  return link.targetLabel.slice(0, 24);
}

export function matchDeepLinkTarget(
  results: HackTarget[],
  link: H4ckDeepLinkTarget,
): HackTarget | null {
  return (
    results.find(
      (t) => t.id === link.targetId && t.kind === link.targetKind,
    ) ?? null
  );
}

/**
 * Gate for applying a UserFaces→H4CK deep link.
 * Must wait until status is loaded so React effect cleanup (status
 * undefined → loaded) does not cancel an in-flight apply that already
 * marked itself done — that left step=type with target=null and hid types.
 */
export function gateH4ckDeepLink(opts: {
  initialTarget: H4ckDeepLinkTarget | null;
  alreadyApplied: boolean;
  statusReady: boolean;
  /** True when every Parallel Threads manual slot is busy. */
  manualSlotsFull: boolean;
}):
  | { action: "idle" }
  | { action: "wait" }
  | {
      action: "apply";
      fallback: HackTarget;
      category: HackTargetCategory;
      searchQuery: string;
    } {
  if (!opts.initialTarget || opts.alreadyApplied) {
    return { action: "idle" };
  }
  if (!opts.statusReady || opts.manualSlotsFull) {
    return { action: "wait" };
  }
  return {
    action: "apply",
    fallback: fallbackHackTargetFromDeepLink(opts.initialTarget),
    category: hackTargetCategoryForKind(opts.initialTarget.targetKind),
    searchQuery: deepLinkSearchQuery(opts.initialTarget),
  };
}
