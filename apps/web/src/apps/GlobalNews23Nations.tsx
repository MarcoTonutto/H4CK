import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { GlobalNewsNationCard } from "@h4ck/shared";
import { INDUSTRY_SECTORS } from "@h4ck/shared";
import {
  ATLAS_BASEMAP_SRC,
  ATLAS_LANDMASSES,
  ATLAS_MOUNTAINS,
  ATLAS_RIVERS,
  ATLAS_SHAPES,
  ATLAS_VIEWBOX,
  BLOC_COLORS,
  LAYER_FILL_OPACITY,
  NATION_GLYPHS,
  type AtlasLayer,
  blocChip,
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
};

const MIN_ZOOM = 0.85;
const MAX_ZOOM = 3.4;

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
  const side = INDUSTRY_SECTORS[top.sectorId]?.side ?? "left";
  return productFill(side, top.affinity);
}

function pinchDistance(a: { clientX: number; clientY: number }, b: {
  clientX: number;
  clientY: number;
}): number {
  const dx = a.clientX - b.clientX;
  const dy = a.clientY - b.clientY;
  return Math.hypot(dx, dy);
}

export function GlobalNews23Nations({ nations, note }: Props) {
  const [layer, setLayer] = useState<AtlasLayer>("politics");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [blocFilter, setBlocFilter] = useState<string>("all");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [sheetOpen, setSheetOpen] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    ox: number;
    oy: number;
    px: number;
    py: number;
    moved: boolean;
    nationId: string | null;
  } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
  } | null>(null);
  /** Single-finger touch tap fallback when PointerEvents aren't synthesized. */
  const touchTapRef = useRef<{
    x: number;
    y: number;
    nationId: string | null;
    moved: boolean;
  } | null>(null);
  /** True once pointerdown ran for the current gesture (skip touch-end select). */
  const hadPointerRef = useRef(false);
  /** Ignore sheet-scrim ghost clicks right after a map/list open. */
  const scrimGuardUntilRef = useRef(0);
  const listRef = useRef<HTMLUListElement | null>(null);
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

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

  // Bottom sheet is phone-only — drop it when crossing back to desktop width.
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 900px)");
    const onChange = () => {
      if (!mq.matches) setSheetOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

  const selectNation = useCallback((id: string) => {
    setSelectedId(id);
    setSheetOpen(true);
    // Touch taps synthesize a click after pointerup; that ghost click can land
    // on the freshly-opened sheet scrim and immediately dismiss it.
    scrimGuardUntilRef.current = performance.now() + 400;
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedId(null);
    setSheetOpen(false);
  }, []);

  const onScrimClick = useCallback(() => {
    if (performance.now() < scrimGuardUntilRef.current) return;
    clearSelection();
  }, [clearSelection]);

  const onWheel = (e: ReactWheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.12 : 0.12;
    setZoom((z) => clampZoom(z + delta));
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    hadPointerRef.current = true;
    const target = e.target as Element;
    const nationEl = target.closest("[data-nation-poly]");
    const nationId = nationEl?.getAttribute("data-nation-poly") ?? null;
    // Do NOT setPointerCapture yet — early capture steals click from <path>.
    dragRef.current = {
      pointerId: e.pointerId,
      ox: e.clientX,
      oy: e.clientY,
      px: pan.x,
      py: pan.y,
      moved: false,
      nationId,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.ox;
    const dy = e.clientY - drag.oy;
    if (!drag.moved && Math.hypot(dx, dy) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setPan({
      x: drag.px + dx,
      y: drag.py + dy,
    });
  };

  const endDrag = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    // Tap (no drag) on a nation → select. Works for mouse + touch PointerEvents.
    if (!drag.moved && drag.nationId) {
      selectNation(drag.nationId);
    }
    // Mouse has no touchend — clear so a later touch-only tap can fall back.
    if (e.pointerType === "mouse") {
      hadPointerRef.current = false;
    }
  };

  const nationIdAtClientPoint = (x: number, y: number): string | null => {
    const el = document.elementFromPoint(x, y);
    const nationEl = el?.closest?.("[data-nation-poly]");
    return nationEl?.getAttribute("data-nation-poly") ?? null;
  };

  const onTouchStart = (e: ReactTouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 2) {
      dragRef.current = null;
      touchTapRef.current = null;
      const [a, b] = [e.touches[0], e.touches[1]];
      if (!a || !b) return;
      pinchRef.current = {
        startDist: pinchDistance(a, b),
        startZoom: zoomRef.current,
      };
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (!t) return;
      touchTapRef.current = {
        x: t.clientX,
        y: t.clientY,
        nationId: nationIdAtClientPoint(t.clientX, t.clientY),
        moved: false,
      };
    }
  };

  const onTouchMove = (e: ReactTouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 2 && pinchRef.current) {
      e.preventDefault();
      const [a, b] = [e.touches[0], e.touches[1]];
      if (!a || !b) return;
      const dist = pinchDistance(a, b);
      const ratio = dist / Math.max(1, pinchRef.current.startDist);
      setZoom(clampZoom(pinchRef.current.startZoom * ratio));
      return;
    }
    const tap = touchTapRef.current;
    if (tap && e.touches.length === 1) {
      const t = e.touches[0];
      if (!t) return;
      if (Math.hypot(t.clientX - tap.x, t.clientY - tap.y) >= 8) {
        tap.moved = true;
      }
    }
  };

  const onTouchEnd = (e: ReactTouchEvent<SVGSVGElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
    // Touch-only engines (no PointerEvents) still need a stationary single-finger tap.
    const tap = touchTapRef.current;
    if (
      e.touches.length === 0 &&
      tap &&
      !tap.moved &&
      !hadPointerRef.current
    ) {
      const changed = e.changedTouches[0];
      const atLift = changed
        ? nationIdAtClientPoint(changed.clientX, changed.clientY)
        : null;
      const id = atLift ?? tap.nationId;
      if (id) selectNation(id);
    }
    if (e.touches.length === 0) {
      touchTapRef.current = null;
      hadPointerRef.current = false;
    }
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const fillOpacity = LAYER_FILL_OPACITY[layer];

  const detailBody = selected ? (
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
            {selected.bloc} · {selected.size} · hack {selected.hackDifficulty}
          </p>
        </div>
        <button
          type="button"
          className={styles.detailClose}
          onClick={clearSelection}
          aria-label="Clear selection"
        >
          ×
        </button>
      </header>
      <p className={styles.detailAxes}>
        {selected.axes.economy} · {selected.axes.power} ·{" "}
        {selected.axes.foreign}
      </p>
      {selected.servicesBlock ? (
        <p className={styles.detailAxes}>
          Services blocked · {selected.servicesBlock.activeCount} active · ×
          {selected.servicesBlock.incomeMult}
          {selected.servicesBlock.expiresAt
            ? ` · until ${new Date(selected.servicesBlock.expiresAt).toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}`
            : ""}
        </p>
      ) : null}
      {selected.electoralInterference ? (
        <p className={styles.detailAxes}>
          Electoral climate unstable ·{" "}
          {selected.electoralInterference.activeCount} active
          {selected.electoralInterference.expiresAt
            ? ` · until ${new Date(selected.electoralInterference.expiresAt).toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}`
            : ""}
        </p>
      ) : null}
      <div className={styles.detailCols}>
        <div>
          <p className={styles.colTitle}>
            {selected.products?.length ? "Products" : "Top sectors"}
          </p>
          <ol>
            {(selected.products?.length
              ? selected.products.slice(0, 8).map((s) => ({
                  sectorId: s.sectorId,
                  name: s.name,
                  pct: s.preferencePct,
                }))
              : selected.topSectors.map((s) => ({
                  sectorId: s.sectorId,
                  name: s.name,
                  pct: s.affinity * 100,
                }))
            ).map((s) => (
              <li key={s.sectorId}>
                {s.name} <span>{s.pct.toFixed(1)}%</span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <p className={styles.colTitle}>Allies</p>
          <ul>
            {(selected.allies ?? []).length === 0 ? (
              <li className={styles.muted}>None listed</li>
            ) : (
              selected.allies.map((f) => (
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
          <p className={styles.colTitle}>Indifferent</p>
          <ul>
            {(selected.indifferent ?? []).length === 0 ? (
              <li className={styles.muted}>None listed</li>
            ) : (
              (selected.indifferent ?? []).map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={styles.inlineLink}
                    onClick={() => selectNation(n.id)}
                  >
                    {n.name}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
        <div>
          <p className={styles.colTitle}>Enemies</p>
          <ul>
            {(selected.enemies ?? selected.rivals ?? []).length === 0 ? (
              <li className={styles.muted}>None listed</li>
            ) : (
              (selected.enemies ?? selected.rivals).map((r) => (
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
  );

  return (
    <section className={styles.atlas} aria-label="Nations atlas">
      <div className={styles.atlasBanner}>
        <p className={styles.atlasBannerKicker}>Modern world atlas</p>
        <p className={styles.atlasBannerBody}>
          Satellite-style basemap with packed nation borders along coasts and
          terrain (inventing continents, not Earth). Politics overprints the
          landforms; products share the same map.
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
      </div>

      <div className={styles.atlasSplit}>
        <div className={styles.mapPane}>
          <div className={styles.mapChrome}>
            <span className={styles.mapChromeTitle}>
              World map · pinch / zoom
            </span>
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
              preserveAspectRatio="xMidYMid slice"
              role="img"
              aria-label="Modern world map of 23 nations"
              onWheel={onWheel}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
              onTouchCancel={onTouchEnd}
            >
              <g
                transform={`translate(${ATLAS_VIEWBOX.w / 2 + pan.x} ${ATLAS_VIEWBOX.h / 2 + pan.y}) scale(${zoom}) translate(${-ATLAS_VIEWBOX.w / 2} ${-ATLAS_VIEWBOX.h / 2})`}
              >
                {/* Geographic basemap */}
                <image
                  href={ATLAS_BASEMAP_SRC}
                  x={0}
                  y={0}
                  width={ATLAS_VIEWBOX.w}
                  height={ATLAS_VIEWBOX.h}
                  preserveAspectRatio="xMidYMid meet"
                  className={styles.basemapImage}
                />

                {/* Soft land silhouette if basemap is slow — tint only */}
                <g opacity="0.12" pointerEvents="none">
                  {ATLAS_LANDMASSES.map((d, i) => (
                    <path key={`land-${i}`} d={d} fill="#c4b89a" />
                  ))}
                </g>

                {/* Terrain ink: mountains + rivers */}
                <g className={styles.terrainInk} pointerEvents="none">
                  {ATLAS_MOUNTAINS.map((d, i) => (
                    <path
                      key={`mtn-${i}`}
                      d={d}
                      fill="none"
                      stroke="#5a4a38"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      opacity="0.45"
                    />
                  ))}
                  {ATLAS_RIVERS.map((d, i) => (
                    <path
                      key={`riv-${i}`}
                      d={d}
                      fill="none"
                      stroke="#2a6a8a"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      opacity="0.55"
                    />
                  ))}
                </g>

                {/* Political / product overlay on geography */}
                <g className={styles.nationOverlay} data-layer={layer}>
                  {ATLAS_SHAPES.map((shape) => {
                    const nation = nationById(nations, shape.id);
                    if (!nation) return null;
                    const inFilter = filteredIds.has(shape.id);
                    const isSelected = selectedId === shape.id;
                    const fill = fillForNation(nation, layer);
                    return (
                      <g key={shape.id}>
                        <path
                          data-nation-poly={shape.id}
                          d={shape.d}
                          className={styles.nationPoly}
                          data-selected={isSelected ? "true" : "false"}
                          data-dimmed={inFilter ? "false" : "true"}
                          style={{ fill, fillOpacity }}
                        >
                          <title>
                            {nation.name} · {blocChip(nation.bloc)}
                          </title>
                        </path>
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

          {/* Desktop / wide: inline detail under list */}
          <aside
            className={`${styles.detailPanel} ${styles.detailPanelInline}`}
            aria-live="polite"
            aria-label="Nation detail"
          >
            {detailBody}
          </aside>
        </div>
      </div>

      {/* Mobile: bottom sheet detail */}
      <div
        className={styles.detailSheet}
        data-open={sheetOpen && selected ? "true" : "false"}
        aria-hidden={!(sheetOpen && selected)}
      >
        <button
          type="button"
          className={styles.detailSheetScrim}
          aria-label="Dismiss nation detail"
          tabIndex={sheetOpen && selected ? 0 : -1}
          onClick={onScrimClick}
        />
        <aside
          className={styles.detailSheetPanel}
          role="dialog"
          aria-modal="true"
          aria-label="Nation detail sheet"
        >
          <div className={styles.detailSheetHandle} aria-hidden="true" />
          {detailBody}
        </aside>
      </div>

      <p className={styles.note}>{note}</p>
    </section>
  );
}
