/** Resource / list UI phases — never treat loading as empty. */
export type LoadPhase = "idle" | "loading" | "empty" | "error" | "ready";

export function resolveLoadPhase(opts: {
  /** True while the first successful fetch has not finished. */
  loading: boolean;
  error?: string | null;
  /** True after at least one successful load for this surface. */
  settled: boolean;
  /** True when settled and there is nothing to show. */
  isEmpty: boolean;
}): LoadPhase {
  if (opts.loading && !opts.settled) return "loading";
  if (opts.error && !opts.settled) return "error";
  if (!opts.settled) return "idle";
  if (opts.isEmpty) return "empty";
  return "ready";
}
