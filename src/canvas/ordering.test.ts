import { describe, expect, test } from "bun:test";
import {
  bringForward,
  bringToFront,
  nextOrder,
  normalizeLoadedOrder,
  reorder,
  sendBackward,
  sendToBack,
  sortByOrder,
} from "./ordering";
import { RectShape, Shape } from "./types";

function rect(id: string, order?: number): RectShape {
  return {
    id,
    type: "rect",
    color: "#fff",
    strokeWidth: 2,
    strokeStyle: "solid",
    rotation: 0,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    ...(order === undefined ? {} : { order }),
  };
}

const ids = (shapes: readonly Shape[]) => shapes.map((s) => s.id);
const orders = (shapes: readonly Shape[]) => Object.fromEntries(shapes.map((s) => [s.id, s.order]));

describe("sortByOrder", () => {
  test("sorts ascending by order", () => {
    expect(ids(sortByOrder([rect("a", 2), rect("b", 0), rect("c", 1)]))).toEqual(["b", "c", "a"]);
  });

  test("puts shapes without an order last", () => {
    expect(ids(sortByOrder([rect("a"), rect("b", 0)]))).toEqual(["b", "a"]);
  });

  test("does not mutate the input", () => {
    const input = [rect("a", 2), rect("b", 0)];
    sortByOrder(input);
    expect(ids(input)).toEqual(["a", "b"]);
  });
});

describe("normalizeLoadedOrder", () => {
  test("legacy drawings with no orders keep their stored order", () => {
    const shapes = [rect("a"), rect("b"), rect("c")];
    const normalized = normalizeLoadedOrder(shapes);
    expect(ids(normalized)).toEqual(["a", "b", "c"]);
    expect(orders(normalized)).toEqual({ a: 0, b: 1, c: 2 });
  });

  test("uses persisted orders where present and fills the rest by position", () => {
    // c was sent to the back before; a and b still fall back to their index.
    const normalized = normalizeLoadedOrder([rect("a", 2), rect("b"), rect("c", 0)]);
    expect(ids(normalized)).toEqual(["c", "b", "a"]);
  });
});

describe("nextOrder", () => {
  test("is one past the highest order", () => {
    expect(nextOrder([rect("a", 0), rect("b", 5)])).toBe(6);
  });

  test("is zero for an empty canvas", () => {
    expect(nextOrder([])).toBe(0);
  });
});

describe("single-step reordering", () => {
  const base = [rect("a", 0), rect("b", 1), rect("c", 2)];

  test("bringForward swaps with the shape in front", () => {
    const next = bringForward(base, "a")!;
    expect(ids(next)).toEqual(["b", "a", "c"]);
    // only the two swapped shapes changed
    expect(orders(next)).toEqual({ a: 1, b: 0, c: 2 });
  });

  test("sendBackward swaps with the shape behind", () => {
    const next = sendBackward(base, "c")!;
    expect(ids(next)).toEqual(["a", "c", "b"]);
    expect(orders(next)).toEqual({ a: 0, b: 2, c: 1 });
  });

  test("bringForward at the top and sendBackward at the bottom are no-ops", () => {
    expect(bringForward(base, "c")).toBeNull();
    expect(sendBackward(base, "a")).toBeNull();
  });

  test("a missing id is a no-op", () => {
    expect(bringForward(base, "zzz")).toBeNull();
    expect(sendBackward(base, "zzz")).toBeNull();
  });
});

describe("jump reordering", () => {
  const base = [rect("a", 0), rect("b", 1), rect("c", 2)];

  test("bringToFront moves only the target", () => {
    const next = bringToFront(base, "a")!;
    expect(ids(next)).toEqual(["b", "c", "a"]);
    expect(orders(next)).toEqual({ a: 3, b: 1, c: 2 });
  });

  test("sendToBack moves only the target", () => {
    const next = sendToBack(base, "c")!;
    expect(ids(next)).toEqual(["c", "a", "b"]);
    expect(orders(next)).toEqual({ a: 0, b: 1, c: -1 });
  });

  test("no-ops when already at the end", () => {
    expect(bringToFront(base, "c")).toBeNull();
    expect(sendToBack(base, "a")).toBeNull();
  });
});

describe("reorder", () => {
  const base = [rect("a", 0), rect("b", 1), rect("c", 2)];

  test("routes each mode to the matching operation", () => {
    expect(ids(reorder(base, "a", "forward")!)).toEqual(["b", "a", "c"]);
    expect(ids(reorder(base, "c", "backward")!)).toEqual(["a", "c", "b"]);
    expect(ids(reorder(base, "b", "front")!)).toEqual(["a", "c", "b"]);
    expect(ids(reorder(base, "b", "back")!)).toEqual(["b", "a", "c"]);
  });

  test("returns null when the shape cannot move", () => {
    expect(reorder(base, "a", "back")).toBeNull();
    expect(reorder(base, "c", "front")).toBeNull();
  });
});
