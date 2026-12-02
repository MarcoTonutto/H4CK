import { OS_APPS, type OsAppId } from "@h4ck/shared";
import type { GlobalClockView } from "../hooks/useGlobalClock";
import { AppIcon } from "./AppIcon";
import { HomeWidgets } from "./HomeWidgets";
import styles from "./HomeGrid.module.css";

interface HomeGridProps {
  appIds: OsAppId[];
  onOpenApp: (id: OsAppId) => void;
  /** When true, only UserFaces stays clickable */
  policeLocked?: boolean;
  /** Display-name overrides (Entrepeniour random misspell on home) */
  nameOverrides?: Partial<Record<OsAppId, string>>;
  /** Shared game clock for desktop widgets */
  clock: Pick<
    GlobalClockView,
    "timeWithSeconds" | "dateLabel" | "gameDayUtc" | "synced"
  >;
}

export function HomeGrid({
  appIds,
  onOpenApp,
  policeLocked = false,
  nameOverrides,
  clock,
}: HomeGridProps) {
  return (
    <section className={styles.home} aria-label="Home screen">
      <div className={styles.grid}>
        {appIds.map((id) => {
          const app = OS_APPS[id];
          const disabled = policeLocked && id !== "userfaces";
          return (
            <AppIcon
              key={id}
              id={id}
              name={nameOverrides?.[id] ?? app.name}
              label={app.label}
              onOpen={onOpenApp}
              disabled={disabled}
              disabledReason={
                disabled ? "Police lock - only chat works" : undefined
              }
            />
          );
        })}
      </div>
      <HomeWidgets clock={clock} />
    </section>
  );
}
