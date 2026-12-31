import {
  WORLD_NATION_LIST,
  WORLD_NATIONS,
  allianceNameForNation,
  deriveAllianceGroups,
  deriveSeedNationRelations,
  INDUSTRY_SECTOR_IDS,
  INDUSTRY_SECTORS,
  nationSectorAffinity,
  topSectorsForNation,
  type GlobalNewsNationCard,
} from "@h4ck/shared";
import { useState } from "react";
import { GlobalNews23Map } from "./GlobalNews23Map";
import { GlobalNews23NationDesk } from "./GlobalNews23NationDesk";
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
  const groups = deriveAllianceGroups(relations);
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
      allianceName: allianceNameForNation(n.id, groups),
      axes: n.axes,
      topSectors: topSectorsForNation(n.id, 5),
      products: INDUSTRY_SECTOR_IDS.map((sectorId) => {
        const affinity = nationSectorAffinity(n.id, sectorId);
        return {
          sectorId,
          name: INDUSTRY_SECTORS[sectorId].name,
          preferencePct: affinity * 100,
          affinity,
        };
      }),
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
 * Preview map and nation list with seed cards (no Store unlock / API).
 */
export function GlobalNews23AtlasSmoke() {
  const nations = nationCards();
  const [tab, setTab] = useState<"map" | "nations">("map");
  return (
    <div
      className={styles.shell}
      data-app="globalnews23"
      data-smoke="globalnews23-atlas"
      data-tab={tab}
    >
      <header className={styles.masthead}>
        <div className={styles.titleBlock}>
          <p className={styles.edition}>World desk · smoke</p>
          <h1 className={styles.brand}>GlobalNews23</h1>
        </div>
        <p className={styles.day}>seed atlas</p>
      </header>
      <div className={styles.tabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "map"}
          data-active={tab === "map" ? "true" : "false"}
          onClick={() => setTab("map")}
        >
          Map
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "nations"}
          data-active={tab === "nations" ? "true" : "false"}
          onClick={() => setTab("nations")}
        >
          Nations
        </button>
      </div>
      <div className={styles.body}>
        <div className={styles.bodyScroll}>
          <main className={styles.main}>
            {tab === "map" ? <GlobalNews23Map nations={nations} /> : null}
            {tab === "nations" ? (
              <GlobalNews23NationDesk
                nations={nations}
                note="Read-only alpha desk. Map colors follow product taste and live alliances."
              />
            ) : null}
          </main>
        </div>
      </div>
    </div>
  );
}
