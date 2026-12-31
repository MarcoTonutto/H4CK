import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  AMARKET_CARD_BACK_PATH,
  type AmarketOpenPackResponse,
  type AmarketPackKind,
} from "@h4ck/shared";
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

const CUT_THRESHOLD = 0.82;
const TAP_SLOP_PX = 12;

export function packImageSrc(kind: AmarketPackKind): string {
  return kind === "premium"
    ? "/amarket/packs/premium.webp"
    : "/amarket/packs/standard.webp";
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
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
    cards.map(() => reducedMotion),
  );

  const phaseRef = useRef<Phase>(phase);
  const revealIndexRef = useRef(0);
  const flippedRef = useRef<boolean[]>(flipped);
  const cutProgressRef = useRef(0);
  const cuttingRef = useRef(false);
  const cutStartXRef = useRef(0);
  const packWidthRef = useRef(240);
  const cutZoneRef = useRef<HTMLDivElement | null>(null);
  const revealPointerRef = useRef<{
    id: number;
    x: number;
    y: number;
  } | null>(null);
  const openTimerRef = useRef<number | null>(null);

  phaseRef.current = phase;
  revealIndexRef.current = revealIndex;
  flippedRef.current = flipped;

  useEffect(() => {
    if (!reducedMotion) return;
    setPhase("summary");
    setFlipped(cards.map(() => true));
  }, [reducedMotion, cards]);

  useEffect(() => {
    return () => {
      if (openTimerRef.current != null) {
        window.clearTimeout(openTimerRef.current);
      }
    };
  }, []);

  const packTitle = kind === "premium" ? "Premium Pack" : "Standard Pack";
  const current = cards[revealIndex];
  const artSrc = packImageSrc(kind);

  function goReveal() {
    setFlash(false);
    setPhase("reveal");
    phaseRef.current = "reveal";
    setRevealIndex(0);
  }

  function finishCut() {
    const p = phaseRef.current;
    if (p !== "sealed" && p !== "tearing") return;
    cuttingRef.current = false;
    setStripGone(true);
    setCutProgress(1);
    cutProgressRef.current = 1;
    setPhase("opening");
    phaseRef.current = "opening";
    setFlash(true);
    if (openTimerRef.current != null) {
      window.clearTimeout(openTimerRef.current);
    }
    openTimerRef.current = window.setTimeout(
      () => {
        goReveal();
      },
      reducedMotion ? 0 : 420,
    );
  }

  function skipAll() {
    if (openTimerRef.current != null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    cuttingRef.current = false;
    setFlipped(cards.map(() => true));
    setStripGone(true);
    setFlash(false);
    setPhase("summary");
    phaseRef.current = "summary";
  }

  function flipOrAdvance() {
    if (phaseRef.current !== "reveal") return;
    const idx = revealIndexRef.current;
    if (!flippedRef.current[idx]) {
      setFlipped((prev) => {
        const next = [...prev];
        next[idx] = true;
        flippedRef.current = next;
        return next;
      });
      return;
    }
    if (idx < cards.length - 1) {
      const nextIdx = idx + 1;
      revealIndexRef.current = nextIdx;
      setRevealIndex(nextIdx);
      return;
    }
    setPhase("summary");
    phaseRef.current = "summary";
  }

  function onCutPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (phaseRef.current !== "sealed" && phaseRef.current !== "tearing") {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    cuttingRef.current = true;
    cutStartXRef.current = e.clientX;
    const el = cutZoneRef.current;
    packWidthRef.current = el ? el.getBoundingClientRect().width : 240;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setPhase("tearing");
    phaseRef.current = "tearing";
  }

  function onCutPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!cuttingRef.current) return;
    e.preventDefault();
    const dx = Math.abs(e.clientX - cutStartXRef.current);
    const p = Math.min(
      1,
      dx / Math.max(36, packWidthRef.current * 0.65),
    );
    cutProgressRef.current = p;
    setCutProgress(p);
    if (p >= CUT_THRESHOLD) {
      finishCut();
    }
  }

  function onCutPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!cuttingRef.current) return;
    e.preventDefault();
    cuttingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (cutProgressRef.current >= CUT_THRESHOLD) {
      finishCut();
    }
  }

  function onRevealPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (phaseRef.current !== "reveal") return;
    // Ignore secondary buttons
    if (e.button !== 0 && e.pointerType === "mouse") return;
    revealPointerRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onRevealPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const start = revealPointerRef.current;
    revealPointerRef.current = null;
    if (!start || start.id !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dist = Math.hypot(dx, dy);
    // Tap or mostly-horizontal swipe advances / flips.
    // Longer vertical drag is ignored so tilt can use vertical motion later.
    if (dist < TAP_SLOP_PX || Math.abs(dx) >= Math.abs(dy) * 0.6) {
      e.preventDefault();
      flipOrAdvance();
    }
  }

  const cutWidthPct = `${Math.max(6, cutProgress * 100)}%`;
  const showPackUi =
    phase === "sealed" || phase === "tearing" || phase === "opening";

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={packTitle}
      data-testid="amarket-pack-opening"
      data-phase={phase}
    >
      <div className={styles.topBar}>
        <h2 className={styles.title}>{packTitle}</h2>
        {phase !== "summary" && (
          <button
            type="button"
            className={styles.skip}
            data-testid="amarket-pack-skip"
            onClick={skipAll}
          >
            Skip
          </button>
        )}
      </div>

      <div className={styles.body}>
        {showPackUi && (
          <>
            <div className={styles.packStage}>
              <div
                className={`${styles.pack} ${phase === "opening" ? styles.packOpenAway : ""}`}
                data-testid="amarket-pack-art"
              >
                <img
                  className={styles.packImage}
                  src={artSrc}
                  alt=""
                  draggable={false}
                />
                <div
                  className={`${styles.tearStrip} ${stripGone ? styles.tearStripGone : ""}`}
                />
                <div
                  className={styles.cutLine}
                  style={{
                    width: cutWidthPct,
                    opacity: cutProgress > 0.02 ? 1 : 0.4,
                  }}
                />
                <div
                  ref={cutZoneRef}
                  className={styles.cutZone}
                  data-testid="amarket-pack-cut-zone"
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
              data-testid="amarket-pack-open-fallback"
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
              data-testid="amarket-pack-reveal-stage"
              data-card-id={current.cardId}
              data-flipped={flipped[revealIndex] ? "1" : "0"}
              onPointerDown={onRevealPointerDown}
              onPointerUp={onRevealPointerUp}
              onPointerCancel={() => {
                revealPointerRef.current = null;
              }}
            >
              {!flipped[revealIndex] ? (
                <div
                  className={`${styles.face} ${styles.faceFront} ${styles.faceSingle}`}
                  data-testid="amarket-pack-card-back"
                >
                  <AmarketCardTilt
                    name="Mystery card"
                    imagePath={AMARKET_CARD_BACK_PATH}
                    rarity="common"
                    fill
                    className={styles.tiltFill}
                    tiltOnly
                  />
                </div>
              ) : (
                <div
                  className={`${styles.face} ${styles.faceFront} ${styles.faceSingle} ${styles.faceRevealIn}`}
                >
                  <AmarketCardTilt
                    name={current.name}
                    imagePath={current.imagePath}
                    rarity={current.rarity}
                    fill
                    className={styles.tiltFill}
                    tiltOnly
                  />
                  <span
                    className={`${styles.badge} ${current.isNew ? "" : styles.badgeOwned}`}
                  >
                    {current.isNew ? "New" : "Already owned"}
                  </span>
                </div>
              )}
              {!flipped[revealIndex] && (
                <button
                  type="button"
                  className={styles.revealHit}
                  data-testid="amarket-pack-reveal-hit"
                  aria-label="Flip card"
                  onClick={(e) => {
                    e.preventDefault();
                    flipOrAdvance();
                  }}
                />
              )}
            </div>
            <p className={styles.metaLine} data-testid="amarket-pack-card-name">
              {flipped[revealIndex] ? current.name : "Mystery card"}
            </p>
            <p className={styles.metaSub}>
              {flipped[revealIndex] ? current.rarity : "Hidden"}
              {" / "}
              Card {revealIndex + 1} of {cards.length}
            </p>
            <button
              type="button"
              className={styles.tapHint}
              data-testid="amarket-pack-flip-button"
              onClick={flipOrAdvance}
            >
              {flipped[revealIndex]
                ? revealIndex >= cards.length - 1
                  ? "See summary"
                  : "Next card"
                : "Tap or swipe to flip"}
            </button>
          </>
        )}

        {phase === "summary" && (
          <div className={styles.summary} data-testid="amarket-pack-summary">
            <h3 className={styles.summaryTitle}>Pack summary</h3>
            <div className={styles.summaryGrid}>
              {cards.map((card, i) => (
                <article
                  key={`${card.cardId}-${i}`}
                  className={`${styles.summaryCard} ${card.rarity === "rare" ? styles.summaryCardRare : ""}`}
                  data-testid={`amarket-pack-summary-card-${i}`}
                  data-card-id={card.cardId}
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
                data-testid="amarket-pack-done"
                onClick={onClose}
              >
                Done
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                data-testid="amarket-pack-open-another"
                onClick={onOpenAnother}
              >
                Open another pack
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
