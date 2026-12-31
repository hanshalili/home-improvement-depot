import assert from "node:assert/strict";
import test from "node:test";
import { rubberBand, swipeStep } from "../../lib/swipe";
import { cleanViewed, MOST_VIEWED, withViewed } from "../../lib/viewed";

test("past the last photo the picture resists more the further it is pulled", () => {
  const pulls = [0, 50, 100, 200, 400, 5000].map((distance) => rubberBand(distance, 300));
  assert.equal(pulls[0], 0);
  for (let index = 1; index < pulls.length; index++) {
    assert.ok(pulls[index] > pulls[index - 1]);
    assert.ok(pulls[index] < 300);
  }
  assert.ok(pulls[1] / 50 > pulls[4] / 400);
  assert.equal(rubberBand(-100, 300), -rubberBand(100, 300));
});

test("a swipe changes the photo only when it is long or quick, and never past an end", () => {
  assert.equal(swipeStep(-120, 900, 0, 2), 1);
  assert.equal(swipeStep(120, 900, 1, 2), -1);
  assert.equal(swipeStep(-25, 50, 0, 2), 1);
  assert.equal(swipeStep(-25, 900, 0, 2), 0);
  assert.equal(swipeStep(-120, 100, 1, 2), 0);
  assert.equal(swipeStep(120, 100, 0, 2), 0);
  assert.equal(swipeStep(0, 100, 0, 2), 0);
});

test("recently viewed products keep the newest first, once each, and ignore anything damaged", () => {
  assert.deepEqual(withViewed(["b", "a"], "a"), ["a", "b"]);
  assert.equal(withViewed(Array.from({ length: 20 }, (_, index) => `p-${index}`), "new").length, MOST_VIEWED);
  assert.deepEqual(cleanViewed(["ok", 3, "../admin", "ok", null]), ["ok"]);
  assert.deepEqual(cleanViewed({ a: 1 }), []);
});
