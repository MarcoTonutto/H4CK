/**
 * Home grid reorder UX (long-press edit mode).
 * Timings are UI choices (iPhone-like); declared in the worker report when ambiguous.
 */

/** Hold duration before edit / reorder mode starts (touch and mouse). */
export const HOME_LONG_PRESS_MS = 500;

/**
 * Pointer travel (px) during the hold that cancels the long press so page
 * scroll and short taps stay free. Below this, the press may still become a
 * long press.
 */
export const HOME_LONG_PRESS_MOVE_CANCEL_PX = 10;

/** Once editing, movement past this starts an active drag reorder. */
export const HOME_EDIT_DRAG_THRESHOLD_PX = 6;

export function hypot2d(dx: number, dy: number): number {
  return Math.hypot(dx, dy);
}

/** True when the finger/mouse moved enough to abort the pending long press. */
export function shouldCancelLongPress(
  dx: number,
  dy: number,
  cancelPx: number = HOME_LONG_PRESS_MOVE_CANCEL_PX,
): boolean {
  return hypot2d(dx, dy) >= cancelPx;
}

/** True when an edit-mode press has moved enough to start dragging. */
export function shouldStartEditDrag(
  dx: number,
  dy: number,
  thresholdPx: number = HOME_EDIT_DRAG_THRESHOLD_PX,
): boolean {
  return hypot2d(dx, dy) >= thresholdPx;
}
