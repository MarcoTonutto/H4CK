import { STUB_APPS, STUB_APP_IDS, type StubAppId } from "@h4ck/shared";
import { AppIcon } from "./AppIcon";
import styles from "./HomeGrid.module.css";

interface HomeGridProps {
  onOpenApp: (id: StubAppId) => void;
}

export function HomeGrid({ onOpenApp }: HomeGridProps) {
  return (
    <section className={styles.home} aria-label="Home screen">
      <div className={styles.grid}>
        {STUB_APP_IDS.map((id) => {
          const app = STUB_APPS[id];
          return (
            <AppIcon
              key={id}
              id={id}
              name={app.name}
              label={app.label}
              onOpen={onOpenApp}
            />
          );
        })}
      </div>
    </section>
  );
}
