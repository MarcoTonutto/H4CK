/**
 * Display grouping for numbers shown to the player.
 * Thousands use a dot: 10000000 becomes 10.000.000.
 * Saved values and input fields stay plain numbers.
 */

function groupIntegerDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function formatFiniteNumber(value: number): string {
  const negative = value < 0 || Object.is(value, -0);
  const abs = Math.abs(value);
  const sign = negative ? "-" : "";

  if (Number.isInteger(abs)) {
    return `${sign}${groupIntegerDigits(abs.toFixed(0))}`;
  }

  const trimmed = abs.toFixed(20).replace(/0+$/, "").replace(/\.$/, "");
  const [intPart, fracPart] = trimmed.split(".");
  const grouped = groupIntegerDigits(intPart ?? "0");
  return fracPart ? `${sign}${grouped},${fracPart}` : `${sign}${grouped}`;
}

/** Group a finite number with dots as thousands separators. */
export function formatMoney(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return formatFiniteNumber(value);
}

/** Same grouping for integer strings and BigInt scores. */
export function formatGroupedInteger(
  value: string | number | bigint,
): string {
  const asBig =
    typeof value === "bigint"
      ? value
      : typeof value === "number"
        ? BigInt(Math.trunc(value))
        : BigInt(value || "0");
  const negative = asBig < 0n;
  const digits = (negative ? -asBig : asBig).toString();
  return `${negative ? "-" : ""}${groupIntegerDigits(digits)}`;
}

/**
 * Read a whole number typed or pasted by the player.
 * Plain digits and grouped forms such as 10.000.000 both work.
 * Empty input stays empty-as-zero only when the caller chooses that.
 */
export function parseGroupedInteger(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === "") return Number.NaN;
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
  if (/^-?\d{1,3}(?:[.\s,]\d{3})+$/.test(trimmed)) {
    return Number(trimmed.replace(/[.\s,]/g, ""));
  }
  return Number(trimmed);
}
