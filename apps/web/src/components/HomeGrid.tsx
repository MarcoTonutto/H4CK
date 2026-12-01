import { OS_APPS, type OsAppId } from "@h4ck/shared";
import { AppIcon } from "./AppIcon";
import styles from "./HomeGrid.module.css";

interface HomeGridProps {
  appIds: OsAppId[];
  onOpenApp: (id: OsAppId) => void;
  /** When true, only UserFaces stays clickable */
  policeLocked?: boolean;
}

export function HomeGrid({
  appIds,
  onOpenApp,
  policeLocked = false,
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
              name={app.name}
              label={app.label}
              onOpen={onOpenApp}
              disabled={disabled}
              disabledReason={
                disabled ? "Police lock — only chat works" : undefined
              }
            />
          );
        })}
      </div>
    </section>
  );
}
