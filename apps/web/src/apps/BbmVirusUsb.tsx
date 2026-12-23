import type { CSSProperties } from "react";
import {
  VIRUS_TYPE_COLORS,
  VIRUS_TYPE_NAMES,
  isVirusTypeId,
} from "@h4ck/shared";
import styles from "./BbmVirusUsb.module.css";

export function virusUsbColor(virusType: string): string | null {
  if (!isVirusTypeId(virusType)) return null;
  return VIRUS_TYPE_COLORS[virusType];
}

export function VirusUsbStick({
  virusType,
  rotate,
  size,
}: {
  virusType: string;
  rotate: boolean;
  size: "store" | "row" | "detail";
}) {
  const color = virusUsbColor(virusType);
  if (!color || !isVirusTypeId(virusType)) {
    return null;
  }
  const name = VIRUS_TYPE_NAMES[virusType];
  const sceneClass =
    size === "row"
      ? `${styles.scene} ${styles.sceneRow}`
      : size === "detail"
        ? `${styles.scene} ${styles.sceneDetail}`
        : styles.scene;
  return (
    <div
      className={sceneClass}
      data-testid="bbm-virus-usb"
      data-virus-type={virusType}
      data-usb-color={color}
      data-rotate={rotate ? "true" : "false"}
      role="img"
      aria-label={`${name} USB stick`}
      style={{ "--usb-color": color } as CSSProperties}
    >
      <div className={`${styles.stick} ${rotate ? styles.rotate : ""}`}>
        <div className={`${styles.face} ${styles.front}`} />
        <div className={`${styles.face} ${styles.back}`} />
        <div className={`${styles.face} ${styles.left}`} />
        <div className={`${styles.face} ${styles.right}`} />
        <div className={`${styles.face} ${styles.top}`} />
        <div className={`${styles.face} ${styles.bottom}`} />
        <div className={styles.plug}>
          <div className={styles.plugMark} />
        </div>
      </div>
    </div>
  );
}
