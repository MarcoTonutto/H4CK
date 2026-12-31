import { useCallback, useEffect, useRef, useState } from "react";
import {
  formatMoney,
  type ShowcaseInventoryChoice,
  type ShowcaseItemKind,
} from "@h4ck/shared";
import { addShowcaseItem, fetchShowcaseChoices } from "../api/client";
import { ShowcaseArt } from "./UserFacesShowcaseArt";
import styles from "./UserFacesShowcase.module.css";

type Filter = "all" | ShowcaseItemKind;

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "data", label: "Data" },
  { id: "card", label: "Cards" },
  { id: "pack", label: "Packs" },
  { id: "component", label: "Parts" },
  { id: "special", label: "Specials" },
  { id: "virus", label: "Viruses" },
];

const KIND_LABEL: Record<ShowcaseItemKind, string> = {
  data: "Data",
  card: "Card",
  pack: "Pack",
  component: "Server part",
  special: "Special",
  virus: "Virus",
};

function choiceId(choice: ShowcaseInventoryChoice): string {
  return `${choice.kind}:${choice.key}`;
}

function choiceDetail(choice: ShowcaseInventoryChoice): string {
  if (choice.kind === "data") {
    return `All ×${formatMoney(choice.quantity ?? 0)}`;
  }
  if (choice.kind === "card" && (choice.quantity ?? 0) > 1) {
    return `1 of ${formatMoney(choice.quantity ?? 0)} copies`;
  }
  return KIND_LABEL[choice.kind];
}

export function ShowcasePicker({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (count: number) => void;
}) {
  const [choices, setChoices] = useState<ShowcaseInventoryChoice[] | null>(
    null,
  );
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const addedRef = useRef(0);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchShowcaseChoices();
      setChoices(res.choices);
      const free = new Set(res.choices.map(choiceId));
      setSelected((prev) => new Set([...prev].filter((id) => free.has(id))));
    } catch (err) {
      setChoices([]);
      setError(
        err instanceof Error ? err.message : "Could not load your inventory",
      );
    }
  }, []);

  useEffect(() => {
    cancelRef.current?.focus();
    void load();
  }, [load]);

  function close() {
    if (busy) return;
    if (addedRef.current > 0) onAdded(addedRef.current);
    else onClose();
  }

  function toggle(id: string) {
    setError(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function add() {
    const picked = (choices ?? []).filter((choice) =>
      selected.has(choiceId(choice)),
    );
    if (picked.length === 0) return;
    setBusy(true);
    setError(null);
    const failed: string[] = [];
    for (const choice of picked) {
      try {
        await addShowcaseItem({ kind: choice.kind, key: choice.key });
        addedRef.current += 1;
      } catch (err) {
        const reason = err instanceof Error ? err.message : "Could not add";
        failed.push(`${choice.name}: ${reason}`);
      }
    }
    if (failed.length === 0) {
      onAdded(addedRef.current);
      return;
    }
    await load();
    setError(`Not added. ${failed.join(". ")}`);
    setBusy(false);
  }

  const q = query.trim().toLowerCase();
  const visible = (choices ?? []).filter(
    (choice) =>
      (filter === "all" || choice.kind === filter) &&
      (!q || choice.name.toLowerCase().includes(q)),
  );
  const count = selected.size;

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="showcase-picker-title"
      data-testid="showcase-picker"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <div className={styles.sheet}>
        <header className={styles.sheetHeader}>
          <button
            ref={cancelRef}
            type="button"
            className={styles.cancel}
            onClick={close}
            disabled={busy}
          >
            Cancel
          </button>
          <h2 id="showcase-picker-title" className={styles.sheetTitle}>
            Add to showcase
          </h2>
        </header>

        <div className={styles.sheetBody}>
          <p className={styles.note}>
            What you add leaves your inventory and stays locked until you remove
            it from Photos. Everyone can see it, and Home gets a post for each
            item.
          </p>
          <input
            type="search"
            className={styles.search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search your inventory"
            aria-label="Search your inventory"
            autoComplete="off"
            spellCheck={false}
          />
          <div
            className={styles.filters}
            role="group"
            aria-label="Inventory groups"
          >
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={styles.filter}
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {choices === null ? (
            <p className={styles.state} role="status">
              Loading your inventory…
            </p>
          ) : visible.length === 0 ? (
            <p className={styles.state}>
              {choices.length === 0
                ? "You have nothing to add right now."
                : "No items match."}
            </p>
          ) : (
            <ul className={styles.grid}>
              {visible.map((choice) => {
                const id = choiceId(choice);
                const on = selected.has(id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      className={styles.tile}
                      aria-pressed={on}
                      data-testid="showcase-choice"
                      data-kind={choice.kind}
                      disabled={busy}
                      onClick={() => toggle(id)}
                    >
                      <ShowcaseArt
                        kind={choice.kind}
                        name={choice.name}
                        imagePath={choice.imagePath}
                      />
                      <span className={styles.check} aria-hidden="true">
                        {on ? "✓" : ""}
                      </span>
                      <span className={styles.tileName}>{choice.name}</span>
                      <span className={styles.tileDetail}>
                        {choiceDetail(choice)}
                      </span>
                      {choice.infected ? (
                        <span className={styles.tileVirus}>Virus attached</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {choices !== null ? (
            <p className={styles.hint}>
              Locked, listed, and reserved items are not shown. Only you can see
              that a copy has a virus.
            </p>
          ) : null}
        </div>

        <footer className={styles.sheetFooter}>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.footerRow}>
            <span className={styles.count} role="status">
              {count === 0 ? "Tap items to select" : `${count} selected`}
            </span>
            <button
              type="button"
              className={styles.add}
              disabled={busy || count === 0}
              onClick={() => void add()}
            >
              {busy ? "Adding…" : "Add to showcase"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
