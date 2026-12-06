import type { PointerEvent as ReactPointerEvent } from "react";
import type { HomeWidgetId } from "@h4ck/shared";
import { formatMoney } from "../lib/formatMoney";
import styles from "./HomeAppWidget.module.css";

interface HomeAppWidgetProps {
  id: HomeWidgetId;
  money: number | null;
  dragging?: boolean;
  /** Home edit / reorder mode (long-press). */
  editing?: boolean;
  onPointerDown?: (event: ReactPointerEvent) => void;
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

export function HomeAppWidget({
  id,
  money,
  dragging = false,
  editing = false,
  onPointerDown,
}: HomeAppWidgetProps) {
  return (
    <article
      className={styles.widget}
      data-widget={id}
      data-dragging={dragging ? "true" : "false"}
      data-editing={editing ? "true" : "false"}
      aria-label="MoneyBank balance"
      onPointerDown={onPointerDown}
    >
      <BankBody money={money} />
    </article>
  );
}
