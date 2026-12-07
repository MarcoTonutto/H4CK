import {
  useCallback,
  useEffect,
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
import {
  HOME_LONG_PRESS_MS,
  shouldCancelLongPress,
  shouldStartEditDrag,
} from "../lib/homeReorder";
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

type PressSession = {
  key: string;
  openApp?: OsAppId;
  startX: number;
  startY: number;
  pointerId: number;
  /** Drag reorder active (only while editing). */
  dragging: boolean;
  /** Long-press timer cancelled by move or release. */
  longPressFired: boolean;
};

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
  const [editing, setEditing] = useState(false);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const pressRef = useRef<PressSession | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const listRef = useRef(items);
  listRef.current = items;

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current != null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const exitEditing = useCallback(() => {
    clearLongPressTimer();
    pressRef.current = null;
    editingRef.current = false;
    setDraggingKey(null);
    setEditing(false);
  }, [clearLongPressTimer]);

  const enterEditing = useCallback((key: string) => {
    // Sync ref immediately so moves before the next paint still enter drag.
    editingRef.current = true;
    setEditing(true);
    const press = pressRef.current;
    if (press && press.key === key) {
      press.longPressFired = true;
    }
  }, []);

  const finishPress = useCallback(() => {
    clearLongPressTimer();
    pressRef.current = null;
    setDraggingKey(null);
  }, [clearLongPressTimer]);

  const moveDrag = useCallback(
    (clientX: number, clientY: number) => {
      const press = pressRef.current;
      if (!press || !editingRef.current) return;

      const dx = clientX - press.startX;
      const dy = clientY - press.startY;
      if (!press.dragging) {
        if (!shouldStartEditDrag(dx, dy)) return;
        press.dragging = true;
        setDraggingKey(press.key);
      }

      const el = document.elementFromPoint(clientX, clientY);
      const cell = el?.closest?.("[data-home-key]") as HTMLElement | null;
      const overKey = cell?.dataset.homeKey;
      if (!overKey || overKey === press.key) return;

      const current = listRef.current;
      const from = current.findIndex((item) => homeItemKey(item) === press.key);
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
    (key: string, event: ReactPointerEvent, openApp?: OsAppId) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      clearLongPressTimer();
      pressRef.current = {
        key,
        openApp,
        startX: event.clientX,
        startY: event.clientY,
        pointerId: event.pointerId,
        dragging: false,
        longPressFired: false,
      };
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);

      if (editingRef.current) {
        // Already editing: wait for move threshold before dragging.
        return;
      }

      longPressTimerRef.current = setTimeout(() => {
        longPressTimerRef.current = null;
        const press = pressRef.current;
        if (!press || press.key !== key) return;
        enterEditing(key);
      }, HOME_LONG_PRESS_MS);
    },
    [clearLongPressTimer, enterEditing],
  );

  const onItemPointerMove = useCallback(
    (event: ReactPointerEvent) => {
      const press = pressRef.current;
      if (!press || press.pointerId !== event.pointerId) return;

      const dx = event.clientX - press.startX;
      const dy = event.clientY - press.startY;

      if (!editingRef.current) {
        // Outside edit mode: cancel long press if the pointer moves (scroll / swipe).
        if (shouldCancelLongPress(dx, dy)) {
          clearLongPressTimer();
          pressRef.current = null;
        }
        return;
      }

      moveDrag(event.clientX, event.clientY);
    },
    [clearLongPressTimer, moveDrag],
  );

  const onItemPointerUp = useCallback(
    (event: ReactPointerEvent) => {
      const press = pressRef.current;
      if (!press || press.pointerId !== event.pointerId) return;
      const wasDragging = press.dragging;
      const wasEditing = editingRef.current;
      const openApp = press.openApp;
      const longPressFired = press.longPressFired;
      finishPress();

      // Tap opens an app only when not editing and this was not a long press.
      if (!wasEditing && !wasDragging && !longPressFired && openApp) {
        onOpenApp(openApp);
      }
    },
    [finishPress, onOpenApp],
  );

  const onItemPointerCancel = useCallback(
    (event: ReactPointerEvent) => {
      const press = pressRef.current;
      if (press && press.pointerId !== event.pointerId) return;
      finishPress();
    },
    [finishPress],
  );

  /** Tap empty home chrome (not an icon / widget cell) exits edit mode. */
  const onHomeBackgroundPointerDown = useCallback(
    (event: ReactPointerEvent) => {
      if (!editingRef.current) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("[data-home-key]")) return;
      if (target?.closest?.("[data-home-done]")) return;
      exitEditing();
    },
    [exitEditing],
  );

  useEffect(() => () => clearLongPressTimer(), [clearLongPressTimer]);

  return (
    <section
      className={styles.home}
      aria-label="Home screen"
      data-editing={editing ? "true" : "false"}
      onPointerDown={onHomeBackgroundPointerDown}
    >
      {editing ? (
        <div className={styles.editBar}>
          <button
            type="button"
            className={styles.done}
            data-home-done="true"
            onClick={exitEditing}
          >
            Done
          </button>
        </div>
      ) : null}
      <HomeWidgets
        clock={clock}
        h4ckInstalled={h4ckInstalled}
        activeHack={activeHack}
        tracking={tracking}
        policeLocked={policeLocked}
      />
      <div
        className={styles.grid}
        data-editing={editing ? "true" : "false"}
        data-dragging={draggingKey ? "true" : "false"}
      >
        {items.map((item, index) => {
          const key = homeItemKey(item);
          const isDragging = draggingKey === key;
          const jiggleDelay = `${(index % 5) * -35}ms`;

          if (item.kind === "widget") {
            return (
              <div
                key={key}
                className={styles.cell}
                data-home-key={key}
                data-span="2"
                data-dragging={isDragging ? "true" : "false"}
                style={{ ["--jiggle-delay" as string]: jiggleDelay }}
                onPointerDown={(e) => onItemPointerDown(key, e)}
                onPointerMove={onItemPointerMove}
                onPointerUp={onItemPointerUp}
                onPointerCancel={onItemPointerCancel}
                onContextMenu={(e) => e.preventDefault()}
              >
                <HomeAppWidget
                  id={item.id}
                  money={money}
                  dragging={isDragging}
                  editing={editing}
                />
              </div>
            );
          }

          const app = OS_APPS[item.id];
          const disabled =
            policeLocked && item.id !== "userfaces" && item.id !== "admin";
          return (
            <div
              key={key}
              className={styles.cell}
              data-home-key={key}
              data-dragging={isDragging ? "true" : "false"}
              style={{ ["--jiggle-delay" as string]: jiggleDelay }}
              onPointerDown={(e) =>
                onItemPointerDown(key, e, disabled ? undefined : item.id)
              }
              onPointerMove={onItemPointerMove}
              onPointerUp={onItemPointerUp}
              onPointerCancel={onItemPointerCancel}
              onContextMenu={(e) => e.preventDefault()}
            >
              <AppIcon
                id={item.id}
                name={nameOverrides?.[item.id] ?? app.name}
                label={app.label}
                onOpen={onOpenApp}
                openOnClick={false}
                disabled={disabled}
                disabledReason={
                  disabled
                    ? "Police lock - only chat and Admin work"
                    : undefined
                }
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
