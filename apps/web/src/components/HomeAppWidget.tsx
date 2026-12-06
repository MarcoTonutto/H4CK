import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { HomeActiveHackView, HomeWidgetId } from "@h4ck/shared";
import { formatRemaining } from "../lib/formatDuration";
import { formatMoney } from "../lib/formatMoney";
import styles from "./HomeAppWidget.module.css";

interface HomeAppWidgetProps {
  id: HomeWidgetId;
  money: number | null;
  activeHack: HomeActiveHackView | null;
  dragging?: boolean;
  onPointerDown?: (event: ReactPointerEvent) => void;
}

function hackTypeLabel(type: string): string {
  if (type === "steal_data") return "Steal";
  if (type === "scam") return "Scam";
  if (type === "spy") return "Spy";
  if (type === "disinfo") return "Disinfo";
  if (type === "hidden_port") return "Hidden port";
  if (type === "sabotage") return "Sabotage";
  if (type === "block_services") return "Block services";
  if (type === "electoral_interference") return "Electoral interference";
  if (type === "counter_hack") return "Counter hack";
  return type;
}

function BankBody({ money }: { money: number | null }) {
  return (
    <>
      <p className={styles.eyebrow}>MoneyBank</p>
      <p className={styles.value} aria-live="polite">
        {money == null ? "…" : formatMoney(money)}
      </p>
      <p className={styles.caption}>Available balance</p>
    </>
  );
}

function HackBody({ activeHack }: { activeHack: HomeActiveHackView | null }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!activeHack) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeHack]);

  if (!activeHack) {
    return (
      <>
        <p className={styles.eyebrow}>H4CK</p>
        <p className={styles.valueIdle}>No hack running</p>
        <p className={styles.caption}>Start one in H4CK</p>
      </>
    );
  }

  const left = formatRemaining(activeHack.endsAt, nowMs);
  return (
    <>
      <p className={styles.eyebrow}>H4CK</p>
      <p className={styles.value} aria-live="polite">
        {left}
      </p>
      <p className={styles.caption}>
        {hackTypeLabel(activeHack.hackType)} · {activeHack.targetLabel}
      </p>
    </>
  );
}

export function HomeAppWidget({
  id,
  money,
  activeHack,
  dragging = false,
  onPointerDown,
}: HomeAppWidgetProps) {
  return (
    <article
      className={styles.widget}
      data-widget={id}
      data-dragging={dragging ? "true" : "false"}
      aria-label={id === "bank" ? "MoneyBank balance" : "Active hack"}
      onPointerDown={onPointerDown}
    >
      {id === "bank" ? (
        <BankBody money={money} />
      ) : (
        <HackBody activeHack={activeHack} />
      )}
    </article>
  );
}
