import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { validEmail } from "../../lib/email-address";
import type { Measure } from "../../lib/requested-size";
import type { ShopItem } from "../../lib/shop";
import { nearestSize, pressSize } from "../../lib/size-choice";

const size = (option: string, width: number, height: number, depth = 24) => ({ id: `${option}-${width}-${height}-${depth}`, option: `${option} ${width}" x ${height}"`, size: { width, height, depth } }) as unknown as ShopItem;
const rows: Measure[] = ["width", "depth", "height"];
const pool = [size("Base", 9, 34.5), size("Base", 12, 34.5), size("Base", 27, 34.5), size("Base", 30, 35), size("Base", 30, 36, 21), size("Base", 33, 35)];

test("a height the chosen width is not made in changes nothing and lists the heights it is made in", () => {
  const thirty = pool[3];
  assert.deepEqual(pressSize(pool, thirty, rows, "height", 34.5), { item: thirty, only: [35, 36], changed: [] });
});

test("a height the chosen width is made in keeps the width and says what else moved", () => {
  const { item, only, changed } = pressSize(pool, pool[3], rows, "height", 36);
  assert.equal(item, pool[4]);
  assert.equal(only, undefined);
  assert.deepEqual(changed, ["depth"]);
});

test("a new width takes the closest height it is made in and says so", () => {
  assert.deepEqual(pressSize(pool, pool[3], rows, "width", 33), { item: pool[5], changed: [] });
  assert.deepEqual(pressSize(pool, pool[3], rows, "width", 9), { item: pool[0], changed: ["height"] });
});

test("another kind keeps the width, or the closest one, and never jumps to the first", () => {
  const walls = [size("Wall", 9, 30, 12), size("Wall", 27, 30, 12), size("Wall", 30, 42, 12)];
  assert.equal(nearestSize(walls, pool[3]), walls[2]);
  assert.equal(nearestSize(walls.slice(0, 2), pool[3]), walls[1]);
});

test("no press on any size of any measurement moves the width by itself", () => {
  for (const near of pool) for (const name of ["depth", "height"] as const) for (const value of new Set(pool.map((item) => item.size![name]!)))
    assert.equal(pressSize(pool, near, rows, name, value).item.size!.width, near.size!.width);
});

test("the form refuses exactly the addresses the server refuses", () => {
  const server = z.email();
  for (const text of ["test@bad", "a@b.co", "maria.lopez+jobs@gmail.com", "o'neil@shop.example", "two..dots@a.com", ".a@b.com", "a@b", "a@b.c", "a b@c.com", "a@-b.com", "a@b..com", "ñ@b.com", "@b.com", "a@b.com."])
    assert.equal(validEmail(text), server.safeParse(text).success, text);
  assert.equal(validEmail("test@bad"), false);
});
