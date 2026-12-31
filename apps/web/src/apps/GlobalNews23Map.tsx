import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  deriveAllianceGroups,
  mapFillFromTasteLean,
  type GlobalNewsNationCard,
} from "@h4ck/shared";
import {
  ATLAS_BASEMAP_SRC,
  ATLAS_LANDMASSES,
  ATLAS_MOUNTAINS,
  ATLAS_RIVERS,
  ATLAS_SHAPES,
  ATLAS_VIEWBOX,
  LAYER_FILL_OPACITY,
} from "./globalNews23Atlas";
import {
  fillForNation,
  relationsFromCards,
  TASTE_LEGEND,
  type AtlasLayer,
} from "./globalNews23Colors";
import { NationEmblem } from "./NationEmblem";
import styles from "./GlobalNews23.module.css";

interface Props {
  nations: GlobalNewsNationCard[];
}

const LAYER_LABELS: Record<AtlasLayer, string> = {
  politics: "Alliances",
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

function pinchDistance(
  a: { clientX: number; clientY: number },
  b: { clientX: number; clientY: number },
): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

export function GlobalNews23Map({ nations }: Props) {
  const [layer, setLayer] = useState<AtlasLayer>("politics");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    pointerId: number;
    ox: number;
    oy: number;
    px: number;
    py: number;
    moved: boolean;
    nationId: string | null;
  } | null>(null);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(
    null,
  );
  const touchTapRef = useRef<{
    x: number;
    y: number;
    nationId: string | null;
    moved: boolean;
  } | null>(null);
  const hadPointerRef = useRef(false);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const selected = selectedId ? nationById(nations, selectedId) : undefined;
  const groups = useMemo(
    () => deriveAllianceGroups(relationsFromCards(nations)),
    [nations],
  );

  const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

  const selectNation = useCallback((id: string) => {
    setSelectedId(id);
  }, []);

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
    if (!drag.moved && drag.nationId) {
      selectNation(drag.nationId);
    }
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
      const a = e.touches[0];
      const b = e.touches[1];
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
      const a = e.touches[0];
      const b = e.touches[1];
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

  return (
    <section className={styles.mapDesk} aria-label="World map">
      <div className={styles.atlasToolbar}>
        <div
          className={styles.layerToggle}
          role="tablist"
          aria-label="Map layers"
        >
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

      <div className={styles.mapPane}>
        <div className={styles.mapChrome}>
          <span className={styles.mapChromeTitle}>World map</span>
          <div className={styles.mapZoomBtns}>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => clampZoom(z - 0.2))}
            >
              −
            </button>
            <button type="button" aria-label="Reset view" onClick={resetView}>
              Reset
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
            aria-label="World map of 23 nations"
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
              <image
                href={ATLAS_BASEMAP_SRC}
                x={0}
                y={0}
                width={ATLAS_VIEWBOX.w}
                height={ATLAS_VIEWBOX.h}
                preserveAspectRatio="xMidYMid meet"
                className={styles.basemapImage}
              />
              <g opacity="0.12" pointerEvents="none">
                {ATLAS_LANDMASSES.map((d, i) => (
                  <path key={`land-${i}`} d={d} fill="#c4b89a" />
                ))}
              </g>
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
              <g className={styles.nationOverlay} data-layer={layer}>
                {ATLAS_SHAPES.map((shape) => {
                  const nation = nationById(nations, shape.id);
                  if (!nation) return null;
                  const isSelected = selectedId === shape.id;
                  const fill = fillForNation(nation, nations, layer);
                  return (
                    <g key={shape.id}>
                      <path
                        data-nation-poly={shape.id}
                        d={shape.d}
                        className={styles.nationPoly}
                        data-selected={isSelected ? "true" : "false"}
                        style={{ fill, fillOpacity }}
                      >
                        <title>
                          {nation.name} · {nation.allianceName}
                        </title>
                      </path>
                    </g>
                  );
                })}
              </g>
            </g>
          </svg>
        </div>

        <div className={styles.mapLegend} aria-label="Legend">
          {TASTE_LEGEND.map((row) => (
            <span key={row.label} className={styles.legendItem}>
              <i style={{ background: mapFillFromTasteLean(row.lean) }} />
              {row.label}
            </span>
          ))}
          {layer === "politics"
            ? groups.map((group) => {
                const sample = nations.find((n) =>
                  group.memberIds.includes(n.id),
                );
                if (!sample) return null;
                return (
                  <span key={group.id} className={styles.legendItem}>
                    <i
                      style={{
                        background: fillForNation(sample, nations, "politics"),
                      }}
                    />
                    {group.name}
                  </span>
                );
              })
            : null}
        </div>
      </div>

      {selected ? (
        <aside className={styles.mapCaption} aria-live="polite">
          <NationEmblem
            nationId={selected.id}
            className={styles.mapCaptionFlag}
            title={`${selected.name} flag`}
          />
          <div>
            <strong>{selected.name}</strong>
            <p>
              {selected.allianceName}
              {selected.topSectors[0]
                ? ` · likes ${selected.topSectors[0].name}`
                : ""}
            </p>
          </div>
          <button
            type="button"
            className={styles.detailClose}
            onClick={() => setSelectedId(null)}
            aria-label="Clear map selection"
          >
            ×
          </button>
        </aside>
      ) : (
        <p className={styles.mapHint}>
          Colors follow product taste. Allied nations share a color. Tap a
          country for its name.
        </p>
      )}
    </section>
  );
}
