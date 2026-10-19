import { describe, expect, test } from "bun:test";
import { cloneShape, cloneShapes, moveShape, moveShapes } from "./shapeOps";
import { EllipseShape, LineShape, PenShape, RectShape, TextShape } from "./types";

const base = {
  color: "#fff",
  strokeWidth: 2,
  strokeStyle: "solid" as const,
  rotation: 0,
};

const pen: PenShape = {
  ...base,
  id: "p",
  type: "pen",
  points: [
    { x: 0, y: 0 },
    { x: 10, y: 5 },
  ],
};
const rect: RectShape = { ...base, id: "r", type: "rect", x: 1, y: 2, width: 10, height: 20 };
const ellipse: EllipseShape = { ...base, id: "e", type: "ellipse", cx: 5, cy: 6, rx: 3, ry: 4 };
const line: LineShape = { ...base, id: "l", type: "line", x1: 0, y1: 0, x2: 10, y2: 10 };
const text: TextShape = { ...base, id: "t", type: "text", x: 7, y: 8, text: "hi", fontSize: 18 };

describe("moveShape", () => {
  test("translates every shape type by the same delta", () => {
    expect(moveShape(pen, 5, -5)).toEqual({
      ...pen,
      points: [
        { x: 5, y: -5 },
        { x: 15, y: 0 },
      ],
    });
    expect(moveShape(rect, 5, -5)).toEqual({ ...rect, x: 6, y: -3 });
    expect(moveShape(ellipse, 5, -5)).toEqual({ ...ellipse, cx: 10, cy: 1 });
    expect(moveShape(line, 5, -5)).toEqual({ ...line, x1: 5, y1: -5, x2: 15, y2: 5 });
    expect(moveShape(text, 5, -5)).toEqual({ ...text, x: 12, y: 3 });
  });

  test("does not mutate the original", () => {
    const before = JSON.parse(JSON.stringify(rect));
    moveShape(rect, 100, 100);
    expect(rect).toEqual(before);
  });
});

describe("moveShapes", () => {
  test("maps the delta over every shape", () => {
    expect(moveShapes([rect, text], 1, 1)).toEqual([
      { ...rect, x: 2, y: 3 },
      { ...text, x: 8, y: 9 },
    ]);
  });
});

describe("cloneShape", () => {
  test("assigns the new id and keeps the geometry", () => {
    const copy = cloneShape(rect, "copy") as RectShape;
    expect(copy.id).toBe("copy");
    expect(copy.x).toBe(rect.x);
    expect(copy.width).toBe(rect.width);
  });

  test("deep-copies freehand points so the clone is independent", () => {
    const copy = cloneShape(pen, "copy") as PenShape;
    expect(copy.points).toEqual(pen.points);
    expect(copy.points).not.toBe(pen.points);
    copy.points[0].x = 999;
    expect(pen.points[0].x).toBe(0);
  });
});

describe("cloneShapes", () => {
  test("draws a unique id for each clone", () => {
    let n = 0;
    const clones = cloneShapes([rect, ellipse], () => `id-${n++}`);
    expect(clones.map((s) => s.id)).toEqual(["id-0", "id-1"]);
  });

  test("returns an empty array for empty input", () => {
    expect(cloneShapes([], () => "x")).toEqual([]);
  });
});
