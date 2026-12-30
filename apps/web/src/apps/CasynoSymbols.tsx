import type { CasynoSymbol } from "@h4ck/shared";

export const CASYNO_SYMBOL_NAMES: Record<CasynoSymbol, string> = {
  cherry: "Cherry",
  bell: "Bell",
  diamond: "Diamond",
  seven: "Seven",
  crown: "Crown",
};

export function CasynoSymbolArt({ symbol }: { symbol: CasynoSymbol }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      {symbol === "cherry" && (
        <>
          <path
            d="M20 40C22 26 30 16 42 9M44 42C42 30 40 20 42 9"
            fill="none"
            stroke="#3f7a2a"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path d="M42 10c8-6 16-2 17 3-7 5-13 3-17-3z" fill="#4f9a32" />
          <circle
            cx="19"
            cy="45"
            r="12"
            fill="#d4142a"
            stroke="#7d0715"
            strokeWidth="2"
          />
          <circle
            cx="45"
            cy="47"
            r="12"
            fill="#e11d33"
            stroke="#7d0715"
            strokeWidth="2"
          />
          <circle cx="15" cy="41" r="3.5" fill="#ffb3ba" />
          <circle cx="41" cy="43" r="3.5" fill="#ffb3ba" />
        </>
      )}
      {symbol === "bell" && (
        <>
          <circle cx="32" cy="53" r="6" fill="#a8650a" />
          <path
            d="M32 8c-11 0-17 9-17 22 0 9-3 13-8 17v4h50v-4c-5-4-8-8-8-17 0-13-6-22-17-22z"
            fill="#f5b81c"
            stroke="#9a5a06"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M22 34c0-9 3-15 8-18"
            fill="none"
            stroke="#fff1b8"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="32" cy="7" r="4" fill="#c27c0c" />
        </>
      )}
      {symbol === "diamond" && (
        <>
          <path
            d="M17 10h30l13 15-28 32L4 25z"
            fill="#22b8d8"
            stroke="#0b5f7a"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path d="M22 25h20L32 57z" fill="#7fe3f5" />
          <path d="M26 10h12l4 15H22z" fill="#c9f6ff" />
          <path
            d="M4 25h56M17 10l5 15 10 32 10-32 5-15"
            fill="none"
            stroke="#0b5f7a"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </>
      )}
      {symbol === "seven" && (
        <path
          d="M10 8h44v12C42 32 36 44 35 58H18c2-16 9-28 19-37H22v6H10z"
          fill="#e3202c"
          stroke="#f2b51d"
          strokeWidth="4"
          strokeLinejoin="round"
          paintOrder="stroke"
        />
      )}
      {symbol === "crown" && (
        <>
          <path
            d="M8 20l13 12L32 12l11 20 13-12-5 28H13z"
            fill="#f7c531"
            stroke="#9a5a06"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <rect
            x="12"
            y="47"
            width="40"
            height="9"
            rx="2"
            fill="#e0a01a"
            stroke="#9a5a06"
            strokeWidth="2.5"
          />
          <circle cx="8" cy="18" r="4.5" fill="#c2185b" />
          <circle cx="32" cy="10" r="5" fill="#c2185b" />
          <circle cx="56" cy="18" r="4.5" fill="#c2185b" />
          <path d="M32 31l6 7-6 7-6-7z" fill="#c2185b" />
        </>
      )}
    </svg>
  );
}
