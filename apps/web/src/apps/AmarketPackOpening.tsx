import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { AmarketOpenPackResponse, AmarketPackKind } from "@h4ck/shared";
import { AmarketCardTilt } from "./AmarketCard3D";
import styles from "./AmarketPackOpening.module.css";

export type PackRevealCard = AmarketOpenPackResponse["cards"][number] & {
  isNew: boolean;
};

type Phase = "sealed" | "tearing" | "opening" | "reveal" | "summary";

interface Props {
  kind: AmarketPackKind;
  cards: PackRevealCard[];
  onClose: () => void;
  /** Return to Store packs so the player can buy another. */
  onOpenAnother: () => void;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    function onChange() {
      setReduced(mq.matches);
    }
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function AmarketPackOpening({
  kind,
  cards,
  onClose,
  onOpenAnother,
}: Props) {
  const reducedMotion = usePrefersReducedMotion();
  const [phase, setPhase] = useState<Phase>(() =>
    reducedMotion ? "summary" : "sealed",
  );
  const [cutProgress, setCutProgress] = useState(0);
  const [stripGone, setStripGone] = useState(false);
  const [flash, setFlash] = useState(false);
  const [revealIndex, setRevealIndex] = useState(0);
  const [flipped, setFlipped] = useState<boolean[]>(() =>
    cards.map(() => false),
  );
  const cutting = useRef(false);
  const startX = useRef(0);
  const packWidth = useRef(1);
  const cutZoneRef = useRef<HTMLDivElement | null>(null);

  const packTitle = kind === "premium" ? "Premium Pack" : "Standard Pack";
  const current = cards[revealIndex];
  const allFlipped = flipped.every(Boolean);

  useEffect(() => {
    if (reducedMotion) {
      setPhase("summary");
      setFlipped(cards.map(() => true));
    }
  }, [reducedMotion, cards]);

  const cutWidth = useMemo(
    () => `${Math.max(4, cutProgress * 100)}%`,
    [cutProgress],
  );

  function finishCut() {
    if (phase !== "sealed" && phase !== "tearing") return;
    setStripGone(true);
    setPhase("opening");
    setFlash(true);
    window.setTimeout(() => {
      setFlash(false);
      setPhase("reveal");
      setRevealIndex(0);
    }, reducedMotion ? 0 : 480);
  }

  function skipAll() {
    setFlipped(cards.map(() => true));
    setPhase("summary");
    setStripGone(true);
    setFlash(false);
  }

  function flipCurrent() {
    if (phase !== "reveal" || !current) return;
    if (!flipped[revealIndex]) {
      setFlipped((prev) => {
        const next = [...prev];
        next[revealIndex] = true;
        return next;
      });
      return;
    }
    if (revealIndex < cards.length - 1) {
      setRevealIndex((i) => i + 1);
      return;
    }
    setPhase("summary");
  }

  function onCutPointerDown(e: ReactPointerEvent) {
    if (phase !== "sealed" && phase !== "tearing") return;
    cutting.current = true;
    startX.current = e.clientX;
    const el = cutZoneRef.current;
    packWidth.current = el ? el.getBoundingClientRect().width : 200;
    e.currentTarget.setPointerCapture(e.pointerId);
    setPhase("tearing");
  }

  function onCutPointerMove(e: ReactPointerEvent) {
    if (!cutting.current) return;
    const dx = Math.abs(e.clientX - startX.current);
    const p = Math.min(1, dx / Math.max(40, packWidth.current * 0.72));
    setCutProgress(p);
    if (p >= 0.88) {
      cutting.current = false;
      finishCut();
    }
  }

  function onCutPointerUp() {
    cutting.current = false;
    if (cutProgress >= 0.88) finishCut();
  }

  // Swipe on reveal stage to flip
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={packTitle}
    >
      <div className={styles.topBar}>
        <h2 className={styles.title}>{packTitle}</h2>
        {phase !== "summary" && (
          <button type="button" className={styles.skip} onClick={skipAll}>
            Skip
          </button>
        )}
      </div>

      <div className={styles.body}>
        {(phase === "sealed" || phase === "tearing" || phase === "opening") && (
          <>
            <div className={styles.packStage}>
              <div
                className={`${styles.pack} ${kind === "premium" ? styles.packPremium : ""} ${phase === "opening" ? styles.packOpenAway : ""}`}
              >
                <div className={styles.packStars} />
                <div
                  className={`${styles.tearStrip} ${stripGone ? styles.tearStripGone : ""}`}
                />
                <div className={styles.packLabel}>
                  <span className={styles.packBrand}>Amarket</span>
                  <span className={styles.packKind}>
                    {kind === "premium" ? "Premium" : "Standard"}
                  </span>
                </div>
                <div className={styles.packArt} aria-hidden>
                  <div className={styles.packArtFace} />
                </div>
                <div
                  className={styles.cutLine}
                  style={{ width: cutWidth, opacity: cutProgress > 0 ? 1 : 0.35 }}
                />
                <div
                  ref={cutZoneRef}
                  className={styles.cutZone}
                  onPointerDown={onCutPointerDown}
                  onPointerMove={onCutPointerMove}
                  onPointerUp={onCutPointerUp}
                  onPointerCancel={onCutPointerUp}
                  role="slider"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(cutProgress * 100)}
                  aria-label="Cut open the pack along the top edge"
                />
              </div>
              <div
                className={`${styles.flash} ${flash ? styles.flashOn : ""}`}
              />
            </div>
            <p className={styles.hint}>
              Drag along the top edge to cut the pack open.
            </p>
            <button
              type="button"
              className={styles.openFallback}
              onClick={finishCut}
            >
              Open pack
            </button>
          </>
        )}

        {phase === "reveal" && current && (
          <>
            {current.rarity === "rare" && flipped[revealIndex] && (
              <div className={styles.rareBurst} aria-hidden />
            )}
            <div
              className={styles.revealStage}
              onPointerDown={(e) => {
                swipeStart.current = { x: e.clientX, y: e.clientY };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerUp={(e) => {
                const start = swipeStart.current;
                swipeStart.current = null;
                if (!start) {
                  flipCurrent();
                  return;
                }
                const dx = e.clientX - start.x;
                const dy = e.clientY - start.y;
                if (Math.hypot(dx, dy) < 8) {
                  flipCurrent();
                  return;
                }
                // Horizontal swipe flips / advances
                if (Math.abs(dx) >= Math.abs(dy)) flipCurrent();
              }}
            >
              <div
                className={`${styles.flipCard} ${flipped[revealIndex] ? styles.flipCardFaceUp : styles.flipCardFaceDown}`}
              >
                <div className={`${styles.face} ${styles.faceBack}`}>
                  <div className={styles.faceBackMark} />
                </div>
                <div className={`${styles.face} ${styles.faceFront}`}>
                  <AmarketCardTilt
                    name={current.name}
                    imagePath={current.imagePath}
                    rarity={current.rarity}
                    fill
                    className={styles.tiltFill}
                  />
                  <span
                    className={`${styles.badge} ${current.isNew ? "" : styles.badgeOwned}`}
                  >
                    {current.isNew ? "New" : "Already owned"}
                  </span>
                </div>
              </div>
            </div>
            <p className={styles.metaLine}>{current.name}</p>
            <p className={styles.metaSub}>
              {current.rarity}
              {" / "}
              Card {revealIndex + 1} of {cards.length}
            </p>
            <button
              type="button"
              className={styles.tapHint}
              onClick={flipCurrent}
            >
              {flipped[revealIndex]
                ? allFlipped || revealIndex >= cards.length - 1
                  ? "See summary"
                  : "Next card"
                : "Tap or swipe to flip"}
            </button>
          </>
        )}

        {phase === "summary" && (
          <div className={styles.summary}>
            <h3 className={styles.summaryTitle}>Pack summary</h3>
            <div className={styles.summaryGrid}>
              {cards.map((card, i) => (
                <article
                  key={`${card.cardId}-${i}`}
                  className={`${styles.summaryCard} ${card.rarity === "rare" ? styles.summaryCardRare : ""}`}
                >
                  <img src={card.imagePath} alt={card.name} />
                  <div className={styles.summaryMeta}>
                    <span className={styles.summaryName}>{card.name}</span>
                    <span className={styles.summaryTag}>
                      {card.isNew ? "New" : "Already owned"}
                      {" / "}
                      {card.rarity}
                    </span>
                  </div>
                </article>
              ))}
            </div>
            <div className={styles.summaryActions}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={onClose}
              >
                Done
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={onOpenAnother}
              >
                Open another pack
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
