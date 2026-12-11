import { useMemo, useState } from "react";
import {
  buildGameWiki,
  filterWikiSections,
  type WikiSection,
} from "@h4ck/shared";
import styles from "./Wiki.module.css";

interface Props {
  onClose: () => void;
}

export function WikiApp({ onClose }: Props) {
  const catalog = useMemo(() => buildGameWiki(), []);
  const [query, setQuery] = useState("");
  const [activeSection, setActiveSection] = useState<string | null>(null);

  const filtered = useMemo(
    () => filterWikiSections(query, catalog),
    [catalog, query],
  );

  const visible: WikiSection[] = useMemo(() => {
    if (!activeSection || query.trim()) return filtered;
    return filtered.filter((section) => section.id === activeSection);
  }, [activeSection, filtered, query]);

  return (
    <div className={styles.shell} data-app="wiki" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={onClose}
          aria-label="Home"
        >
          ← Home
        </button>
        <h1 className={styles.title}>Wiki</h1>
      </header>

      <div className={styles.toolbar}>
        <label className={styles.searchLabel} htmlFor="wiki-search">
          Search
        </label>
        <input
          id="wiki-search"
          className={styles.search}
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveSection(null);
          }}
          placeholder="Search weights and measures"
          autoComplete="off"
          enterKeyHint="search"
        />
      </div>

      <nav className={styles.toc} aria-label="Wiki contents">
        <button
          type="button"
          className={
            !activeSection || query.trim()
              ? styles.tocItemActive
              : styles.tocItem
          }
          onClick={() => setActiveSection(null)}
        >
          All
        </button>
        {catalog.map((section) => (
          <button
            key={section.id}
            type="button"
            className={
              activeSection === section.id && !query.trim()
                ? styles.tocItemActive
                : styles.tocItem
            }
            onClick={() => {
              setQuery("");
              setActiveSection(section.id);
            }}
          >
            {section.title}
          </button>
        ))}
      </nav>

      <main className={styles.body}>
        {visible.length === 0 ? (
          <p className={styles.empty}>No matching entries.</p>
        ) : (
          visible.map((section) => (
            <section
              key={section.id}
              id={`wiki-${section.id}`}
              className={styles.section}
              aria-labelledby={`wiki-heading-${section.id}`}
            >
              <h2
                id={`wiki-heading-${section.id}`}
                className={styles.sectionTitle}
              >
                {section.title}
              </h2>
              <p className={styles.sectionSummary}>{section.summary}</p>
              <ul className={styles.list}>
                {section.entries.map((row) => (
                  <li key={row.id} className={styles.row}>
                    <div className={styles.rowLabel}>{row.label}</div>
                    <div className={styles.rowValue}>{row.value}</div>
                    {row.note ? (
                      <p className={styles.rowNote}>{row.note}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </main>
    </div>
  );
}
