import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HOME_EDIT_DRAG_THRESHOLD_PX,
  HOME_LONG_PRESS_MOVE_CANCEL_PX,
  HOME_LONG_PRESS_MS,
  shouldCancelLongPress,
  shouldStartEditDrag,
} from "../../apps/web/src/lib/homeReorder.ts";

describe("home reorder long-press helpers", () => {
  it("uses a half-second long press and small move cancel", () => {
    assert.equal(HOME_LONG_PRESS_MS, 500);
    assert.equal(HOME_LONG_PRESS_MOVE_CANCEL_PX, 10);
    assert.equal(HOME_EDIT_DRAG_THRESHOLD_PX, 6);
  });

  it("cancels long press only after cancel travel", () => {
    assert.equal(shouldCancelLongPress(0, 0), false);
    assert.equal(shouldCancelLongPress(9, 0), false);
    assert.equal(shouldCancelLongPress(10, 0), true);
    assert.equal(shouldCancelLongPress(6, 8), true);
  });

  it("starts edit drag after threshold travel", () => {
    assert.equal(shouldStartEditDrag(0, 0), false);
    assert.equal(shouldStartEditDrag(5, 0), false);
    assert.equal(shouldStartEditDrag(6, 0), true);
    assert.equal(shouldStartEditDrag(4, 5), true);
  });
});
