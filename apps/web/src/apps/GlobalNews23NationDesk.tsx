import { useMemo, useState } from "react";
import {
  INDUSTRY_SECTOR_IDS,
  INDUSTRY_SECTORS,
  nationLore,
  type GlobalNewsNationCard,
  type WorldNationId,
} from "@h4ck/shared";
import { NationEmblem } from "./NationEmblem";
import styles from "./GlobalNews23.module.css";

interface Props {
  nations: GlobalNewsNationCard[];
  note: string;
}

function nationById(
  nations: GlobalNewsNationCard[],
  id: string,
): GlobalNewsNationCard | undefined {
  return nations.find((n) => n.id === id);
}

function RelationList({
  title,
  rows,
  onOpen,
}: {
  title: string;
  rows: Array<{ id: WorldNationId; name: string }>;
  onOpen: (id: string) => void;
}) {
  return (
    <div>
      <p className={styles.colTitle}>{title}</p>
      <ul className={styles.relationList}>
        {rows.length === 0 ? (
          <li className={styles.muted}>None listed</li>
        ) : (
          rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                className={styles.relationBtn}
                onClick={() => onOpen(row.id)}
              >
                <NationEmblem
                  nationId={row.id}
                  className={styles.relationFlag}
                  title={`${row.name} flag`}
                />
                {row.name}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

export function GlobalNews23NationDesk({ nations, note }: Props) {
  const [filter, setFilter] = useState("");
  const [allianceFilter, setAllianceFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const alliances = useMemo(() => {
    const set = new Set(nations.map((n) => n.allianceName));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [nations]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return nations.filter((n) => {
      if (allianceFilter !== "all" && n.allianceName !== allianceFilter) {
        return false;
      }
      if (!q) return true;
      const top = n.topSectors[0]?.name ?? "";
      return (
        n.name.toLowerCase().includes(q) ||
        n.allianceName.toLowerCase().includes(q) ||
        top.toLowerCase().includes(q)
      );
    });
  }, [nations, filter, allianceFilter]);

  const selected = selectedId ? nationById(nations, selectedId) : undefined;

  if (selected) {
    const lore = nationLore(selected.id);
    const products =
      selected.products && selected.products.length > 0
        ? selected.products
        : INDUSTRY_SECTOR_IDS.map((sectorId) => {
            const top = selected.topSectors.find((s) => s.sectorId === sectorId);
            return {
              sectorId,
              name: INDUSTRY_SECTORS[sectorId].name,
              preferencePct: (top?.affinity ?? 0.5) * 100,
              affinity: top?.affinity ?? 0.5,
            };
          });
    const ranked = [...products].sort(
      (a, b) => b.preferencePct - a.preferencePct || a.name.localeCompare(b.name),
    );

    return (
      <section className={styles.nationDesk} aria-label="Nation detail">
        <button
          type="button"
          className={styles.backBtn}
          onClick={() => setSelectedId(null)}
        >
          Back to nations
        </button>
        <header className={styles.detailHeader}>
          <NationEmblem
            nationId={selected.id}
            className={styles.detailFlag}
            title={`${selected.name} flag`}
          />
          <div>
            <h2>{selected.name}</h2>
            <p>
              {selected.allianceName} · {selected.size} · hack{" "}
              {selected.hackDifficulty}
            </p>
          </div>
        </header>
        <p className={styles.detailAxes}>
          {selected.axes.economy} · {selected.axes.power} ·{" "}
          {selected.axes.foreign}
        </p>
        {selected.servicesBlock ? (
          <p className={styles.detailAxes}>
            Services blocked · {selected.servicesBlock.activeCount} active · ×
            {selected.servicesBlock.incomeMult}
          </p>
        ) : null}
        {selected.electoralInterference ? (
          <p className={styles.detailAxes}>
            Electoral climate unstable ·{" "}
            {selected.electoralInterference.activeCount} active
          </p>
        ) : null}
        <p className={styles.loreText}>{lore.description}</p>
        <h3 className={styles.loreHeading}>History</h3>
        <p className={styles.loreText}>{lore.history}</p>
        <h3 className={styles.loreHeading}>Product tastes</h3>
        <ol className={styles.productList}>
          {ranked.map((row) => (
            <li key={row.sectorId}>
              <span>{row.name}</span>
              <span className={styles.productBarTrack}>
                <span
                  className={styles.productBarFill}
                  style={{ width: `${Math.max(2, row.preferencePct)}%` }}
                />
              </span>
              <span>{row.preferencePct.toFixed(1)}%</span>
            </li>
          ))}
        </ol>
        <h3 className={styles.loreHeading}>Relations</h3>
        <div className={styles.relationGrid}>
          <RelationList
            title="Alliances"
            rows={selected.allies}
            onOpen={setSelectedId}
          />
          <RelationList
            title="Friends"
            rows={selected.friends}
            onOpen={setSelectedId}
          />
          <RelationList
            title="Enemies"
            rows={selected.enemies ?? selected.rivals ?? []}
            onOpen={setSelectedId}
          />
        </div>
        <p className={styles.note}>{note}</p>
      </section>
    );
  }

  return (
    <section className={styles.nationDesk} aria-label="Nation list">
      <div className={styles.listFilters}>
        <label className={styles.filterField}>
          <span>Filter</span>
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Name, alliance, product"
            aria-label="Filter nations"
          />
        </label>
        <label className={styles.filterField}>
          <span>Alliance</span>
          <select
            value={allianceFilter}
            onChange={(e) => setAllianceFilter(e.target.value)}
            aria-label="Filter by alliance"
          >
            <option value="all">All alliances</option>
            {alliances.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className={styles.nationList}>
        {filtered.map((n) => {
          const top = n.topSectors[0];
          return (
            <li key={n.id}>
              <button
                type="button"
                data-nation-id={n.id}
                className={styles.nationRow}
                onClick={() => setSelectedId(n.id)}
              >
                <NationEmblem
                  nationId={n.id}
                  className={styles.rowFlag}
                  title={`${n.name} flag`}
                />
                <span className={styles.rowName}>{n.name}</span>
                <span className={styles.rowChip} data-kind="bloc">
                  {n.allianceName}
                </span>
                <span className={styles.rowChip} data-kind="product">
                  {top ? top.name : "-"}
                </span>
              </button>
            </li>
          );
        })}
        {filtered.length === 0 ? (
          <li className={styles.listEmpty}>No nations match this filter.</li>
        ) : null}
      </ul>
      <p className={styles.note}>{note}</p>
    </section>
  );
}
