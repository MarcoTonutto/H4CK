import {
  packDisplayName,
  type AmarketPackKind,
  type TargetKind,
} from "@h4ck/shared";
import {
  DATA_DOSSIER_STORE_SRC,
  dataDossierAlt,
  dataDossierFamily,
} from "../lib/bbmDataDossier";
import { packImageSrc } from "./AmarketPackOpening";
import { VirusUsbStick } from "./BbmVirusUsb";
import { parseServerPartLabel, ServerPartModel } from "./ServerPartModel";
import styles from "./BigBlackMarket.module.css";

export function DataDossier({
  kind,
  size,
}: {
  kind: TargetKind | string;
  size: "store" | "row" | "detail";
}) {
  const family = dataDossierFamily(kind);
  const alt = dataDossierAlt(family);
  if (size === "store") {
    return (
      <img
        src={DATA_DOSSIER_STORE_SRC[family]}
        alt={alt}
        data-testid="bbm-store-data-preview"
        data-dossier={family}
      />
    );
  }
  if (size === "detail") {
    return (
      <img
        src={DATA_DOSSIER_STORE_SRC[family]}
        alt={alt}
        width={168}
        height={224}
        data-testid="bbm-inventory-data-preview"
        data-dossier={family}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 32 32"
      width="28"
      height="28"
      role="img"
      aria-label={alt}
      data-testid="bbm-inventory-data-preview"
      data-dossier={family}
    >
      <rect x="3" y="4" width="26" height="25" rx="2" fill="#1b2834" stroke="#6fd9a0" strokeWidth="1.4" />
      <path d="M6 7.5h20v3.2H6z" fill="#d7d0c2" />
      <rect x="7" y="12.2" width="18" height="14.2" rx="1.2" fill="#cfc6b4" />
      {family === "person" ? (
        <>
          <circle cx="16" cy="17.2" r="3.1" fill="#1a1a1a" />
          <path d="M10.4 25.4c.8-3.6 2.8-5.2 5.6-5.2s4.8 1.6 5.6 5.2" fill="#1a1a1a" />
        </>
      ) : null}
      {family === "company" ? (
        <path
          d="M10.2 25.2V16.4h4.1v-2.3h7.5v11.1h-2.3v-3.4h-1.6v3.4zm5.2-8.8h1.5v1.6h-1.5zm2.6 0h1.5v1.6H18zm-2.6 2.8h1.5v1.6h-1.5zm2.6 0h1.5v1.6H18z"
          fill="#1a1a1a"
        />
      ) : null}
      {family === "nation" ? (
        <>
          <path d="M11.2 14.2v11.2" stroke="#1a1a1a" strokeWidth="1.8" />
          <path d="M12.2 14.6h10.2l-2.2 3.3 2.2 3.3H12.2z" fill="#1a1a1a" />
        </>
      ) : null}
    </svg>
  );
}

export function PackArt({
  kind,
  size,
}: {
  kind: AmarketPackKind;
  size: "store" | "row" | "detail";
}) {
  return (
    <img
      className={styles.packArt}
      src={packImageSrc(kind)}
      alt={packDisplayName(kind)}
      data-testid="bbm-pack-art"
      data-pack={kind}
      data-size={size}
    />
  );
}

export function VirusUsb({
  virusType,
  size,
}: {
  virusType: string;
  size: "store" | "row" | "detail";
}) {
  return (
    <VirusUsbStick
      virusType={virusType}
      rotate={size === "store" || size === "detail"}
      size={size}
    />
  );
}

export function ServerPart({
  kind,
  level,
  size,
}: {
  kind: string;
  level: number;
  size: "store" | "row" | "detail";
}) {
  return <ServerPartModel kind={kind} level={level} size={size} />;
}

export function ServerPartFromName({
  name,
  size,
}: {
  name: string;
  size: "store" | "row" | "detail";
}) {
  const parsed = parseServerPartLabel(name);
  if (!parsed) return null;
  return (
    <ServerPartModel kind={parsed.kind} level={parsed.level} size={size} />
  );
}

export function VirusIcon() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <circle cx="16" cy="16" r="7" fill="#3a1020" stroke="#e04555" />
      <path
        d="M16 4v5M16 23v5M4 16h5M23 16h5M7 7l3.5 3.5M21.5 21.5 25 25M25 7l-3.5 3.5M7 25l3.5-3.5"
        stroke="#e04555"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export function CamouflagedVirusIcon() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <rect x="7" y="5" width="18" height="22" rx="2" fill="#1a2230" stroke="#d7b15a" />
      <circle cx="16" cy="16" r="5" fill="#3a1020" stroke="#e04555" />
      <path d="M16 9v2M16 21v2M11 16h2M19 16h2" stroke="#e04555" strokeWidth="1.4" />
    </svg>
  );
}
