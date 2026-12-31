import {
  WORLD_NATION_LIST,
  WORLD_NATIONS,
  deriveSeedNationRelations,
  topSectorsForNation,
  type GlobalNewsNationCard,
} from "@h4ck/shared";
import { GlobalNews23Nations } from "./GlobalNews23Nations";
import styles from "./GlobalNews23.module.css";

function named(ids: GlobalNewsNationCard["allies"][number]["id"][]) {
  return ids.map((fid) => ({
    id: fid,
    name: WORLD_NATIONS[fid].name,
  }));
}

/** Same shape as server `nationCard`: seed-backed desk without API. */
function nationCards(): GlobalNewsNationCard[] {
  const relations = deriveSeedNationRelations();
  return WORLD_NATION_LIST.map((n) => {
    const lists = relations.get(n.id) ?? {
      allies: [],
      friends: [],
      indifferent: [],
      enemies: [],
    };
    return {
      id: n.id,
      name: n.name,
      size: n.size,
      hackDifficulty: n.hackDifficulty,
      bloc: n.bloc,
      axes: n.axes,
      topSectors: topSectorsForNation(n.id, 5),
      allies: named(lists.allies),
      friends: named(lists.friends),
      indifferent: named(lists.indifferent),
      enemies: named(lists.enemies),
      rivals: named(lists.enemies),
    };
  });
}

/**
 * DEV-only: `?smoke=globalnews23-atlas`
 * Preview Nations atlas with seed cards (no Store unlock / API).
 */
export function GlobalNews23AtlasSmoke() {
  const nations = nationCards();
  return (
    <div
      className={styles.shell}
      data-app="globalnews23"
      data-smoke="globalnews23-atlas"
    >
      <header className={styles.masthead}>
        <div className={styles.titleBlock}>
          <p className={styles.edition}>World desk · smoke</p>
          <h1 className={styles.brand}>GlobalNews23</h1>
        </div>
        <p className={styles.day}>seed atlas</p>
      </header>
      <div className={styles.tabs} role="tablist">
        <button type="button" role="tab" aria-selected={false} data-active="false">
          Headlines
        </button>
        <button type="button" role="tab" aria-selected={true} data-active="true">
          Nations
        </button>
      </div>
      <div className={styles.body}>
        <main className={styles.main}>
          <GlobalNews23Nations
            nations={nations}
            note="Read-only alpha desk. Modern world basemap · politics overlays geography."
          />
        </main>
      </div>
    </div>
  );
}
