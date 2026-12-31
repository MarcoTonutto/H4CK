import { useEffect, useMemo, useRef, useState } from "react";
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
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLElement>(null);
  const tocRef = useRef<HTMLElement>(null);
  const [tocMoreLeft, setTocMoreLeft] = useState(false);
  const [tocMoreRight, setTocMoreRight] = useState(false);
  const searching = query.trim().length > 0;

  const searched = useMemo(
    () => filterWikiSections(query, catalog),
    [catalog, query],
  );

  const visible: WikiSection[] = useMemo(() => {
    if (!activeSection) return searched;
    return searched.filter((section) => section.id === activeSection);
  }, [activeSection, searched]);

  const resultCount = visible.reduce((sum, section) => {
    const tableRows =
      section.tables?.reduce((count, table) => count + table.rows.length, 0) ??
      0;
    const shownEntries = searching ? section.entries.length : 0;
    return sum + section.guide.length + tableRows + shownEntries;
  }, 0);

  const activeChip = catalog.find((section) => section.id === activeSection);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [activeSection, query]);

  function updateTocOverflow() {
    const toc = tocRef.current;
    if (!toc) return;
    const maxScroll = toc.scrollWidth - toc.clientWidth;
    setTocMoreLeft(toc.scrollLeft > 4);
    setTocMoreRight(maxScroll > 4 && toc.scrollLeft < maxScroll - 4);
  }

  useEffect(() => {
    const toc = tocRef.current;
    if (!toc) return;
    updateTocOverflow();
    toc.addEventListener("scroll", updateTocOverflow, { passive: true });
    const observer = new ResizeObserver(updateTocOverflow);
    observer.observe(toc);
    return () => {
      toc.removeEventListener("scroll", updateTocOverflow);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const active = tocRef.current?.querySelector('[aria-pressed="true"]');
    active?.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: "smooth",
    });
    const frame = window.requestAnimationFrame(updateTocOverflow);
    return () => window.cancelAnimationFrame(frame);
  }, [activeSection]);

  function clearSearch() {
    setQuery("");
    searchRef.current?.focus();
  }

  function showAllTopics() {
    setQuery("");
    setActiveSection(null);
  }

  return (
    <div className={styles.shell} data-app="wiki" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={onClose}
          aria-label="Home"
        >
          Home
        </button>
        <div className={styles.brand}>
          <p className={styles.kicker}>Game book</p>
          <h1 className={styles.title}>Wiki</h1>
        </div>
      </header>

      <div className={styles.tools}>
        <label className={styles.searchLabel} htmlFor="wiki-search">
          Search the Wiki
        </label>
        <div className={styles.searchRow}>
          <input
            ref={searchRef}
            id="wiki-search"
            className={styles.search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Type a word, like virus or steal"
            autoComplete="off"
            enterKeyHint="search"
          />
          {searching ? (
            <button
              type="button"
              className={styles.clearSearch}
              onClick={clearSearch}
            >
              Clear
            </button>
          ) : null}
        </div>

        <p className={styles.filterStatus} aria-live="polite">
          {searching && activeChip
            ? `Looking in ${activeChip.chip} for "${query.trim()}".`
            : searching
              ? `Looking in every topic for "${query.trim()}".`
              : activeChip
                ? `Topic: ${activeChip.title}.`
                : "All topics."}{" "}
          {visible.length === 0
            ? "No pages match."
            : `${visible.length} ${visible.length === 1 ? "topic" : "topics"}, ${resultCount} ${resultCount === 1 ? "line" : "lines"}.`}
        </p>

        {tocMoreLeft || tocMoreRight ? (
          <p className={styles.tocHint}>Swipe the row to see more topics.</p>
        ) : null}

        <div
          className={styles.tocWrap}
          data-more-left={tocMoreLeft ? "true" : "false"}
          data-more-right={tocMoreRight ? "true" : "false"}
        >
          <nav className={styles.toc} aria-label="Wiki topics" ref={tocRef}>
            <button
              type="button"
              className={!activeSection ? styles.tocItemActive : styles.tocItem}
              aria-pressed={!activeSection}
              onClick={() => setActiveSection(null)}
            >
              All
            </button>
            {catalog.map((section) => (
              <button
                key={section.id}
                type="button"
                className={
                  activeSection === section.id
                    ? styles.tocItemActive
                    : styles.tocItem
                }
                aria-pressed={activeSection === section.id}
                onClick={() => setActiveSection(section.id)}
              >
                {section.chip}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <main className={styles.body} ref={bodyRef}>
        {visible.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>Nothing matches.</p>
            <p className={styles.emptyText}>
              Try a shorter word, tap All, or clear the search.
            </p>
            <div className={styles.emptyActions}>
              {searching ? (
                <button
                  type="button"
                  className={styles.emptyBtn}
                  onClick={clearSearch}
                >
                  Clear search
                </button>
              ) : null}
              <button
                type="button"
                className={styles.emptyBtn}
                onClick={showAllTopics}
              >
                Show all topics
              </button>
            </div>
          </div>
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
              {section.guide.map((paragraph) => (
                <p key={paragraph} className={styles.guide}>
                  {paragraph}
                </p>
              ))}
              {section.tables?.map((wikiTable) => (
                <div key={wikiTable.id} className={styles.tableWrap}>
                  <table className={styles.table}>
                    <caption className={styles.tableCaption}>
                      {wikiTable.caption}
                    </caption>
                    <thead>
                      <tr>
                        {wikiTable.headers.map((header) => (
                          <th key={header} scope="col">
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {wikiTable.rows.map((row, rowIndex) => (
                        <tr key={`${wikiTable.id}-${rowIndex}`}>
                          {row.map((cell, cellIndex) => (
                            <td key={`${wikiTable.id}-${rowIndex}-${cellIndex}`}>
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
              {searching ? (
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
              ) : null}
            </section>
          ))
        )}
      </main>
    </div>
  );
}
