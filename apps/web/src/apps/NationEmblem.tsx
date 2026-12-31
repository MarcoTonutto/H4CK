import type { ReactNode } from "react";
import type { WorldNationId } from "@h4ck/shared";

interface Props {
  nationId: WorldNationId;
  className?: string;
  title?: string;
}

function Svg({
  children,
  className,
  title,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 32"
      role="img"
      aria-label={title}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

export function NationEmblem({ nationId, className, title }: Props) {
  const label = title ?? `${nationId} emblem`;
  switch (nationId) {
    case "golia":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#7a1f18" />
          <rect x="20" y="6" width="8" height="20" fill="#1b1f24" />
          <rect x="16" y="22" width="16" height="4" fill="#d8c7a2" />
          <rect x="22" y="10" width="4" height="4" fill="#d8c7a2" />
        </Svg>
      );
    case "braka":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#4a1814" />
          <path d="M10 24 L24 6 L38 24 Z" fill="#c45a3a" />
          <rect x="22" y="14" width="4" height="10" fill="#1b1f24" />
        </Svg>
      );
    case "domo":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#dfece8" />
          <path
            d="M8 24 V14 A16 16 0 0 1 40 14 V24"
            fill="none"
            stroke="#1f6f78"
            strokeWidth="3"
          />
          <rect x="22" y="16" width="4" height="8" fill="#1f6f78" />
        </Svg>
      );
    case "goro":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#8c241c" />
          <path d="M0 22 H48 V32 H0 Z" fill="#1d3d4a" />
          <path d="M18 22 L24 8 L30 22 Z" fill="#e8d7a8" />
        </Svg>
      );
    case "tuscaria":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#6b2a1c" />
          <rect x="10" y="18" width="28" height="6" fill="#cfc3a8" />
          <path d="M16 18 L24 8 L32 18 Z" fill="#cfc3a8" />
        </Svg>
      );
    case "homiria_nord":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#2a2d32" />
          <rect y="14" width="48" height="4" fill="#a33a2c" />
          <rect x="8" y="8" width="6" height="16" fill="#cfc3a8" />
          <rect x="34" y="8" width="6" height="16" fill="#cfc3a8" />
        </Svg>
      );
    case "homiria_sud":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#f0d7a2" />
          <circle cx="24" cy="14" r="7" fill="#d9782a" />
          <path d="M0 24 Q12 20 24 24 T48 24 V32 H0 Z" fill="#2a6a8a" />
        </Svg>
      );
    case "amaran":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#e7f2ea" />
          <path d="M24 26 C24 14 16 12 16 8 C22 10 24 14 24 14 C24 14 26 10 32 8 C32 12 24 14 24 26 Z" fill="#2f6b4f" />
          <rect x="22" y="24" width="4" height="4" fill="#2f6b4f" />
        </Svg>
      );
    case "lowe":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#f4f1e6" />
          <rect x="10" y="8" width="28" height="2" fill="#3d6b4f" />
          <rect x="10" y="14" width="22" height="2" fill="#3d6b4f" />
          <rect x="10" y="20" width="26" height="2" fill="#3d6b4f" />
        </Svg>
      );
    case "soveriti":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#c4a15a" />
          <path d="M24 6 L28 16 H20 Z" fill="#6b4a18" />
          <path d="M16 26 C18 16 30 16 32 26" fill="#6b4a18" />
        </Svg>
      );
    case "malla":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#6b1f3a" />
          <path d="M12 20 L16 10 L24 16 L32 10 L36 20 Z" fill="#e8c872" />
          <rect x="12" y="20" width="24" height="3" fill="#e8c872" />
        </Svg>
      );
    case "parateni":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#2f6b4f" />
          <path d="M0 22 Q12 16 24 22 T48 22 V32 H0 Z" fill="#d8c27a" />
          <rect x="22" y="6" width="4" height="14" fill="#e8f0d8" />
        </Svg>
      );
    case "berendir":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#1d3557" />
          <circle cx="24" cy="16" r="7" fill="none" stroke="#d8e4f0" strokeWidth="2" />
          <path d="M24 9 V23 M17 16 H31" stroke="#d8e4f0" strokeWidth="1.5" />
        </Svg>
      );
    case "samassa":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#2a4a5c" />
          <circle cx="24" cy="12" r="3" fill="#d8e4f0" />
          <path
            d="M24 15 V24 M18 20 Q24 26 30 20"
            fill="none"
            stroke="#d8e4f0"
            strokeWidth="2"
          />
        </Svg>
      );
    case "unidas":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#243e6a" />
          <path d="M8 10 H40 L34 16 H14 Z" fill="#d8e4f0" />
          <path d="M8 18 H40 L34 24 H14 Z" fill="#8aa4c8" />
        </Svg>
      );
    case "domoria":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#8a6a32" />
          <path d="M6 26 L18 10 L26 20 L34 8 L42 26 Z" fill="#3a2a18" />
          <path d="M22 26 L26 18 L30 26 Z" fill="#d8c27a" />
        </Svg>
      );
    case "boloenta":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#c4a15a" />
          <rect x="8" y="18" width="32" height="4" fill="#3a2a18" />
          <path d="M12 18 Q24 6 36 18" fill="none" stroke="#3a2a18" strokeWidth="2" />
        </Svg>
      );
    case "weren":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#5a3a22" />
          <rect x="6" y="14" width="36" height="5" rx="2" fill="#c4a15a" />
          <circle cx="14" cy="16.5" r="3" fill="#1b1f24" />
          <circle cx="34" cy="16.5" r="3" fill="#1b1f24" />
        </Svg>
      );
    case "jota":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#1f6f78" />
          <ellipse cx="24" cy="18" rx="10" ry="5" fill="#e8d7a8" />
          <path d="M30 18 L38 14 L38 22 Z" fill="#e8d7a8" />
        </Svg>
      );
    case "zaniry":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#1f3d2a" />
          <path d="M16 24 L24 8 L32 24" fill="none" stroke="#d8c27a" strokeWidth="2" />
          <rect x="22" y="16" width="4" height="10" fill="#d8c27a" />
        </Svg>
      );
    case "amyriad":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#2a4a62" />
          <path d="M8 20 Q16 10 24 20 T40 20" fill="none" stroke="#d8e4f0" strokeWidth="2" />
          <path d="M8 14 Q16 6 24 14 T40 14" fill="none" stroke="#8ad0c8" strokeWidth="2" />
        </Svg>
      );
    case "lasty":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#d8c27a" />
          <path d="M6 24 L18 12 L26 20 L36 10 L42 24 Z" fill="#4a6b32" />
        </Svg>
      );
    case "porran":
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#5a2418" />
          <rect x="21" y="6" width="6" height="20" fill="#cfc3a8" />
          <rect x="16" y="10" width="16" height="4" fill="#cfc3a8" />
        </Svg>
      );
    default:
      return (
        <Svg className={className} title={label}>
          <rect width="48" height="32" fill="#6a6356" />
        </Svg>
      );
  }
}
