import {
  useCallback,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  OS_APPS,
  homeItemKey,
  type HomeActiveHackView,
  type HomeLayoutItem,
  type OsAppId,
} from "@h4ck/shared";
import type { GlobalClockView } from "../hooks/useGlobalClock";
import { AppIcon } from "./AppIcon";
import { HomeAppWidget } from "./HomeAppWidget";
import { HomeWidgets } from "./HomeWidgets";
import styles from "./HomeGrid.module.css";

interface HomeGridProps {
  items: HomeLayoutItem[];
  onReorder: (next: HomeLayoutItem[]) => void;
  onOpenApp: (id: OsAppId) => void;
  /** When true, only UserFaces stays clickable */
  policeLocked?: boolean;
  /** Display-name overrides (Entrepeniour random misspell on home) */
  nameOverrides?: Partial<Record<OsAppId, string>>;
  /** Shared game clock for decorative home widgets */
  clock: Pick<
    GlobalClockView,
    "timeWithSeconds" | "dateLabel" | "gameDayUtc" | "synced"
  >;
  money: number | null;
  activeHack: HomeActiveHackView | null;
  h4ckInstalled: boolean;
  tracking: number;
}

const DRAG_THRESHOLD_PX = 8;

export function HomeGrid({
  items,
  onReorder,
  onOpenApp,
  policeLocked = false,
  nameOverrides,
  clock,
  money,
  activeHack,
  h4ckInstalled,
  tracking,
}: HomeGridProps) {
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const dragRef = useRef<{
    key: string;
    startX: number;
    startY: number;
    active: boolean;
    pointerId: number;
  } | null>(null);
  const listRef = useRef(items);
  listRef.current = items;

  const finishDrag = useCallback(() => {
    dragRef.current = null;
    setDraggingKey(null);
  }, []);

  const moveDrag = useCallback(
    (clientX: number, clientY: number) => {
      const drag = dragRef.current;
      if (!drag) return;

      const dx = clientX - drag.startX;
      const dy = clientY - drag.startY;
      if (!drag.active) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        drag.active = true;
        setDraggingKey(drag.key);
      }

      const el = document.elementFromPoint(clientX, clientY);
      const cell = el?.closest?.("[data-home-key]") as HTMLElement | null;
      const overKey = cell?.dataset.homeKey;
      if (!overKey || overKey === drag.key) return;

      const current = listRef.current;
      const from = current.findIndex((item) => homeItemKey(item) === drag.key);
      const to = current.findIndex((item) => homeItemKey(item) === overKey);
      if (from < 0 || to < 0 || from === to) return;

      const next = current.slice();
      const [moved] = next.splice(from, 1);
      if (!moved) return;
      next.splice(to, 0, moved);
      onReorder(next);
    },
    [onReorder],
  );

  const onItemPointerDown = useCallback(
    (key: string, event: ReactPointerEvent) => {
      if (event.button !== 0) return;
      dragRef.current = {
        key,
        startX: event.clientX,
        startY: event.clientY,
        active: false,
        pointerId: event.pointerId,
      };
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    },
    [],
  );

  const onItemPointerMove = useCallback(
    (event: ReactPointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      moveDrag(event.clientX, event.clientY);
    },
    [moveDrag],
  );

  const onItemPointerUp = useCallback(
    (event: ReactPointerEvent, openApp?: OsAppId) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const wasDrag = drag.active;
      finishDrag();
      if (!wasDrag && openApp) {
        onOpenApp(openApp);
      }
    },
    [finishDrag, onOpenApp],
  );

  return (
    <section className={styles.home} aria-label="Home screen">
      <HomeWidgets
        clock={clock}
        h4ckInstalled={h4ckInstalled}
        activeHack={activeHack}
        tracking={tracking}
        policeLocked={policeLocked}
      />
      <div
        className={styles.grid}
        data-dragging={draggingKey ? "true" : "false"}
      >
        {items.map((item) => {
          const key = homeItemKey(item);
          const isDragging = draggingKey === key;

          if (item.kind === "widget") {
            return (
              <div
                key={key}
                className={styles.cell}
                data-home-key={key}
                data-span="2"
                data-dragging={isDragging ? "true" : "false"}
                onPointerDown={(e) => onItemPointerDown(key, e)}
                onPointerMove={onItemPointerMove}
                onPointerUp={(e) => onItemPointerUp(e)}
                onPointerCancel={finishDrag}
              >
                <HomeAppWidget
                  id={item.id}
                  money={money}
                  dragging={isDragging}
                />
              </div>
            );
          }

          const app = OS_APPS[item.id];
          const disabled = policeLocked && item.id !== "userfaces";
          return (
            <div
              key={key}
              className={styles.cell}
              data-home-key={key}
              data-dragging={isDragging ? "true" : "false"}
              onPointerDown={(e) => onItemPointerDown(key, e)}
              onPointerMove={onItemPointerMove}
              onPointerUp={(e) =>
                onItemPointerUp(e, disabled ? undefined : item.id)
              }
              onPointerCancel={finishDrag}
            >
              <AppIcon
                id={item.id}
                name={nameOverrides?.[item.id] ?? app.name}
                label={app.label}
                onOpen={onOpenApp}
                openOnClick={false}
                disabled={disabled}
                disabledReason={
                  disabled ? "Police lock - only chat works" : undefined
                }
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
