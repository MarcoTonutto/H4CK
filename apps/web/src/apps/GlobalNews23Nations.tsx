import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { GlobalNewsNationCard } from "@h4ck/shared";
import { INDUSTRY_SECTORS } from "@h4ck/shared";
import {
  ATLAS_SHAPES,
  ATLAS_VIEWBOX,
  BLOC_COLORS,
  NATION_GLYPHS,
  type AtlasLayer,
  blocChip,
  preferenceFill,
  productFill,
} from "./globalNews23Atlas";
import styles from "./GlobalNews23.module.css";

interface Props {
  nations: GlobalNewsNationCard[];
  note: string;
}

const LAYER_LABELS: Record<AtlasLayer, string> = {
  politics: "Politics",
  products: "Products",
  preferences: "Preferences",
};

function nationById(
  nations: GlobalNewsNationCard[],
  id: string,
): GlobalNewsNationCard | undefined {
  return nations.find((n) => n.id === id);
}

function fillForNation(
  nation: GlobalNewsNationCard,
  layer: AtlasLayer,
): string {
  if (layer === "politics") {
    return BLOC_COLORS[nation.bloc] ?? "#6a6356";
  }
  const top = nation.topSectors[0];
  if (!top) return "#9a9284";
  if (layer === "products") {
    const side = INDUSTRY_SECTORS[top.sectorId]?.side ?? "left";
    return productFill(side, top.affinity);
  }
  return preferenceFill(top.affinity);
}

export function GlobalNews23Nations({ nations, note }: Props) {
  const [layer, setLayer] = useState<AtlasLayer>("politics");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [blocFilter, setBlocFilter] = useState<string>("all");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    pointerId: number;
    ox: number;
    oy: number;
    px: number;
    py: number;
  } | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const blocs = useMemo(() => {
    const set = new Set(nations.map((n) => n.bloc));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [nations]);

  const selected = selectedId ? nationById(nations, selectedId) : undefined;

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return nations.filter((n) => {
      if (blocFilter !== "all" && n.bloc !== blocFilter) return false;
      if (!q) return true;
      const glyph = NATION_GLYPHS[n.id] ?? "";
      const top = n.topSectors[0]?.name ?? "";
      return (
        n.name.toLowerCase().includes(q) ||
        glyph.toLowerCase().includes(q) ||
        n.bloc.toLowerCase().includes(q) ||
        top.toLowerCase().includes(q)
      );
    });
  }, [nations, filter, blocFilter]);

  const filteredIds = useMemo(
    () => new Set(filtered.map((n) => n.id)),
    [filtered],
  );

  useEffect(() => {
    if (!selectedId) return;
    const row = listRef.current?.querySelector(
      `[data-nation-id="${selectedId}"]`,
    );
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  const selectNation = useCallback((id: string) => {
    setSelectedId(id);
  }, []);

  const clampZoom = (z: number) => Math.min(3.2, Math.max(0.85, z));

  const onWheel = (e: ReactWheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.12 : 0.12;
    setZoom((z) => clampZoom(z + delta));
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const target = e.target as Element;
    if (target.closest("[data-nation-poly]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      ox: e.clientX,
      oy: e.clientY,
      px: pan.x,
      py: pan.y,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    setPan({
      x: drag.px + (e.clientX - drag.ox),
      y: drag.py + (e.clientY - drag.oy),
    });
  };

  const endDrag = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const layerCaption =
    layer === "politics"
      ? "Alliance / sympathy coloring from seed blocs."
      : layer === "products"
        ? "Tint by top sector lean (right = rust, left = teal)."
        : "Nation product-pref strength from desk seed. Player preference overlay: none yet.";

  return (
    <section className={styles.atlas} aria-label="Nations atlas">
      <div className={styles.atlasBanner}>
        <p className={styles.atlasBannerKicker}>Temporary invented atlas</p>
        <p className={styles.atlasBannerBody}>
          Game-world desk chart — not Earth. Real political map lands in beta.
        </p>
      </div>

      <div className={styles.atlasToolbar}>
        <div className={styles.layerToggle} role="tablist" aria-label="Map layers">
          {(Object.keys(LAYER_LABELS) as AtlasLayer[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={layer === key}
              data-active={layer === key ? "true" : "false"}
              onClick={() => setLayer(key)}
            >
              {LAYER_LABELS[key]}
            </button>
          ))}
        </div>
        <p className={styles.layerCaption}>{layerCaption}</p>
      </div>

      <div className={styles.atlasSplit}>
        <div className={styles.mapPane}>
          <div className={styles.mapChrome}>
            <span className={styles.mapChromeTitle}>Wire atlas · zoomable</span>
            <div className={styles.mapZoomBtns}>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => clampZoom(z - 0.2))}
              >
                −
              </button>
              <button type="button" aria-label="Reset view" onClick={resetView}>
                reset
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => clampZoom(z + 0.2))}
              >
                +
              </button>
            </div>
          </div>

          <div className={styles.mapViewport}>
            <svg
              className={styles.mapSvg}
              viewBox={`0 0 ${ATLAS_VIEWBOX.w} ${ATLAS_VIEWBOX.h}`}
              role="img"
              aria-label="Invented world map of 23 nations"
              onWheel={onWheel}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <defs>
                <pattern
                  id="gn23-sea"
                  width="16"
                  height="16"
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="16" height="16" fill="#d7e2ea" />
                  <path
                    d="M0 8h16M8 0v16"
                    stroke="#c5d3de"
                    strokeWidth="0.6"
                  />
                </pattern>
              </defs>
              <rect
                width={ATLAS_VIEWBOX.w}
                height={ATLAS_VIEWBOX.h}
                fill="url(#gn23-sea)"
              />
              <g
                transform={`translate(${ATLAS_VIEWBOX.w / 2 + pan.x} ${ATLAS_VIEWBOX.h / 2 + pan.y}) scale(${zoom}) translate(${-ATLAS_VIEWBOX.w / 2} ${-ATLAS_VIEWBOX.h / 2})`}
              >
                {/* soft continent underlay */}
                <ellipse
                  cx="220"
                  cy="260"
                  rx="210"
                  ry="200"
                  fill="#ebe4d4"
                  opacity="0.55"
                />
                <ellipse
                  cx="620"
                  cy="300"
                  rx="280"
                  ry="230"
                  fill="#ebe4d4"
                  opacity="0.55"
                />
                {ATLAS_SHAPES.map((shape) => {
                  const nation = nationById(nations, shape.id);
                  if (!nation) return null;
                  const inFilter = filteredIds.has(shape.id);
                  const isSelected = selectedId === shape.id;
                  const fill = fillForNation(nation, layer);
                  return (
                    <g key={shape.id}>
                      <polygon
                        data-nation-poly={shape.id}
                        points={shape.points}
                        className={styles.nationPoly}
                        data-selected={isSelected ? "true" : "false"}
                        data-dimmed={inFilter ? "false" : "true"}
                        style={{ fill }}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectNation(shape.id);
                        }}
                      >
                        <title>
                          {nation.name} · {blocChip(nation.bloc)}
                        </title>
                      </polygon>
                      <text
                        x={shape.cx}
                        y={shape.cy}
                        className={styles.nationGlyph}
                        data-dimmed={inFilter ? "false" : "true"}
                        pointerEvents="none"
                      >
                        {NATION_GLYPHS[shape.id]}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          <div className={styles.mapLegend} aria-label="Legend">
            {layer === "politics"
              ? Object.entries(BLOC_COLORS).map(([bloc, color]) => (
                  <span key={bloc} className={styles.legendItem}>
                    <i style={{ background: color }} />
                    {blocChip(bloc)}
                  </span>
                ))
              : null}
            {layer === "products" ? (
              <>
                <span className={styles.legendItem}>
                  <i style={{ background: productFill("right", 0.85) }} />
                  Right-lean sectors
                </span>
                <span className={styles.legendItem}>
                  <i style={{ background: productFill("left", 0.85) }} />
                  Left-lean sectors
                </span>
              </>
            ) : null}
            {layer === "preferences" ? (
              <span className={styles.legendItem}>
                <i style={{ background: preferenceFill(0.9) }} />
                Stronger desk prefs
              </span>
            ) : null}
          </div>
        </div>

        <div
          className={styles.listPane}
          data-has-detail={selected ? "true" : "false"}
        >
          <div className={styles.listFilters}>
            <label className={styles.filterField}>
              <span>Filter</span>
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Name, glyph, sector…"
                aria-label="Filter nations"
              />
            </label>
            <label className={styles.filterField}>
              <span>Bloc</span>
              <select
                value={blocFilter}
                onChange={(e) => setBlocFilter(e.target.value)}
                aria-label="Filter by bloc"
              >
                <option value="all">All blocs</option>
                {blocs.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <ul
            ref={listRef}
            className={styles.nationList}
            aria-label="Nation list"
          >
            {filtered.map((n) => {
              const top = n.topSectors[0];
              const isSelected = selectedId === n.id;
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    data-nation-id={n.id}
                    className={styles.nationRow}
                    data-selected={isSelected ? "true" : "false"}
                    onClick={() => selectNation(n.id)}
                  >
                    <span
                      className={styles.rowGlyph}
                      style={{
                        background: BLOC_COLORS[n.bloc] ?? "#6a6356",
                      }}
                    >
                      {NATION_GLYPHS[n.id]}
                    </span>
                    <span className={styles.rowName}>{n.name}</span>
                    <span className={styles.rowChip} data-kind="bloc">
                      {blocChip(n.bloc)}
                    </span>
                    <span className={styles.rowChip} data-kind="product">
                      {top ? top.name : "—"}
                    </span>
                  </button>
                </li>
              );
            })}
            {filtered.length === 0 ? (
              <li className={styles.listEmpty}>No nations match this filter.</li>
            ) : null}
          </ul>

          <aside
            className={styles.detailPanel}
            aria-live="polite"
            aria-label="Nation detail"
          >
            {selected ? (
              <>
                <header className={styles.detailHeader}>
                  <span
                    className={styles.detailGlyph}
                    style={{
                      background: BLOC_COLORS[selected.bloc] ?? "#6a6356",
                    }}
                  >
                    {NATION_GLYPHS[selected.id]}
                  </span>
                  <div>
                    <h2>{selected.name}</h2>
                    <p>
                      {selected.bloc} · {selected.size} · hack{" "}
                      {selected.hackDifficulty}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={styles.detailClose}
                    onClick={() => setSelectedId(null)}
                    aria-label="Clear selection"
                  >
                    ×
                  </button>
                </header>
                <p className={styles.detailAxes}>
                  {selected.axes.economy} · {selected.axes.power} ·{" "}
                  {selected.axes.foreign}
                </p>
                <div className={styles.detailCols}>
                  <div>
                    <p className={styles.colTitle}>Top sectors</p>
                    <ol>
                      {selected.topSectors.map((s) => (
                        <li key={s.sectorId}>
                          {s.name}{" "}
                          <span>{(s.affinity * 100).toFixed(0)}%</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <p className={styles.colTitle}>Friends</p>
                    <ul>
                      {selected.friends.length === 0 ? (
                        <li className={styles.muted}>None listed</li>
                      ) : (
                        selected.friends.map((f) => (
                          <li key={f.id}>
                            <button
                              type="button"
                              className={styles.inlineLink}
                              onClick={() => selectNation(f.id)}
                            >
                              {f.name}
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                  <div>
                    <p className={styles.colTitle}>Rivals</p>
                    <ul>
                      {selected.rivals.length === 0 ? (
                        <li className={styles.muted}>None listed</li>
                      ) : (
                        selected.rivals.map((r) => (
                          <li key={r.id}>
                            <button
                              type="button"
                              className={styles.inlineLink}
                              onClick={() => selectNation(r.id)}
                            >
                              {r.name}
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                </div>
              </>
            ) : (
              <p className={styles.detailEmpty}>
                Select a nation on the map or list for the desk brief.
              </p>
            )}
          </aside>
        </div>
      </div>

      <p className={styles.note}>{note}</p>
    </section>
  );
}
