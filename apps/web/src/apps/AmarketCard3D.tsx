import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  AMARKET_CARD_BACK_PATH,
  type AmarketSeriesRarity,
} from "@h4ck/shared";
import styles from "./AmarketCard3D.module.css";

const MAX_TILT = 16;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export interface AmarketCardTiltProps {
  name: string;
  imagePath: string;
  rarity: AmarketSeriesRarity | string;
  className?: string;
  style?: CSSProperties;
  /** Stretch card to fill the parent box (pack reveal). */
  fill?: boolean;
  /**
   * When true, only apply tilt after the pointer moves (so parent tap handlers
   * can flip / advance without fighting capture).
   */
  tiltOnly?: boolean;
  /** Extra overlay (rare burst, new badge, etc.) */
  children?: ReactNode;
}

/** Interactive tilt card face reused by fullscreen viewer and pack opening. */
export function AmarketCardTilt({
  name,
  imagePath,
  rarity,
  className,
  style,
  fill = false,
  tiltOnly = false,
  children,
}: AmarketCardTiltProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const pointerId = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const tilting = useRef(false);
  const holo = rarity === "rare" || rarity === "uncommon" || rarity === "ultra";
  const holoStrong = rarity === "rare" || rarity === "ultra";

  function applyFromClient(clientX: number, clientY: number) {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (clientX - rect.left) / Math.max(1, rect.width);
    const py = (clientY - rect.top) / Math.max(1, rect.height);
    const y = clamp((px - 0.5) * 2 * MAX_TILT, -MAX_TILT, MAX_TILT);
    const x = clamp((0.5 - py) * 2 * MAX_TILT, -MAX_TILT, MAX_TILT);
    setTilt({ x, y });
  }

  function rest() {
    pointerId.current = null;
    origin.current = null;
    tilting.current = false;
    setDragging(false);
    setTilt({ x: 0, y: 0 });
  }

  useEffect(() => {
    function onOrient(ev: DeviceOrientationEvent) {
      if (pointerId.current != null) return;
      const beta = ev.beta ?? 0;
      const gamma = ev.gamma ?? 0;
      const x = clamp((-beta / 45) * MAX_TILT, -MAX_TILT, MAX_TILT);
      const y = clamp((gamma / 45) * MAX_TILT, -MAX_TILT, MAX_TILT);
      setTilt({ x, y });
    }
    window.addEventListener("deviceorientation", onOrient);
    return () => window.removeEventListener("deviceorientation", onOrient);
  }, []);

  const shineX = 50 + tilt.y * 2.2;
  const shineY = 50 - tilt.x * 2.2;

  return (
    <div
      ref={stageRef}
      className={`${styles.stageInline} ${className ?? ""}`}
      style={style}
      onPointerDown={(e) => {
        pointerId.current = e.pointerId;
        origin.current = { x: e.clientX, y: e.clientY };
        tilting.current = !tiltOnly;
        if (!tiltOnly) {
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          applyFromClient(e.clientX, e.clientY);
        }
      }}
      onPointerMove={(e) => {
        if (pointerId.current !== e.pointerId) return;
        if (tiltOnly && !tilting.current && origin.current) {
          const dist = Math.hypot(
            e.clientX - origin.current.x,
            e.clientY - origin.current.y,
          );
          if (dist < 10) return;
          tilting.current = true;
          setDragging(true);
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
        }
        if (!tilting.current && tiltOnly) return;
        applyFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={rest}
      onPointerCancel={rest}
    >
      <div
        className={`${styles.card} ${fill ? styles.cardFill : ""} ${dragging ? styles.cardDragging : ""}`}
        style={{
          transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        }}
      >
        <img
          className={styles.art}
          src={imagePath}
          alt={name}
          draggable={false}
        />
        <div
          className={styles.shine}
          style={{
            background: `radial-gradient(circle at ${shineX}% ${shineY}%, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.15) 28%, transparent 55%)`,
          }}
        />
        {holo && (
          <div
            className={`${styles.holo} ${holoStrong ? styles.holoStrong : ""}`}
            style={{
              background: `linear-gradient(${105 + tilt.y * 3}deg, transparent 20%, rgba(255,120,200,0.35) 35%, rgba(120,220,255,0.4) 50%, rgba(255,220,120,0.35) 65%, transparent 80%)`,
              opacity: holoStrong
                ? 0.55 + Math.abs(tilt.x + tilt.y) / 80
                : 0.28,
            }}
          />
        )}
        {children}
      </div>
    </div>
  );
}

interface Props {
  name: string;
  imagePath: string;
  rarity: AmarketSeriesRarity | string;
  onClose: () => void;
  /** Start on the shared card back (harness / deep links). */
  initialFace?: "front" | "back";
}

export function AmarketCard3D({
  name,
  imagePath,
  rarity,
  onClose,
  initialFace = "front",
}: Props) {
  const [showBack, setShowBack] = useState(initialFace === "back");
  const faceName = showBack ? "Card back" : name;
  const facePath = showBack ? AMARKET_CARD_BACK_PATH : imagePath;
  const faceRarity = showBack ? "common" : rarity;
  const ultraFront = !showBack && rarity === "ultra";

  if (typeof document === "undefined") return null;

  // Portal above the OS chrome. BigBlackMarket is a stacking context at
  // z-index 15, so a fixed overlay left inside it stays under the status bar.
  return createPortal(
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={name}
      data-face={showBack ? "back" : "front"}
      data-testid="amarket-card-3d"
    >
      <div className={styles.top}>
        <button type="button" className={styles.close} onClick={onClose}>
          Close
        </button>
        <h2 className={styles.title}>{faceName}</h2>
        <button
          type="button"
          className={styles.close}
          data-testid="amarket-card-3d-flip"
          onClick={() => setShowBack((v) => !v)}
        >
          {showBack ? "Front" : "Back"}
        </button>
      </div>
      <div className={styles.stage}>
        <div
          className={`${styles.cardMount}${ultraFront ? ` ${styles.ultraMount}` : ""}`}
        >
          {ultraFront ? (
            <div className={styles.ultraBurst} aria-hidden />
          ) : null}
          <AmarketCardTilt
            key={facePath}
            name={faceName}
            imagePath={facePath}
            rarity={faceRarity}
          />
        </div>
      </div>
      <p className={styles.hint}>
        Drag to tilt. Tap Back to see the reverse. Close when done.
      </p>
    </div>,
    document.body,
  );
}
