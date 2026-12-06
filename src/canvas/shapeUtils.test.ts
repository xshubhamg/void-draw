import { describe, expect, test } from "bun:test";
import {
  EllipseShape,
  LineShape,
  PenShape,
  Point,
  RectShape,
  Shape,
  StickerShape,
  TextShape,
} from "./types";
import {
  getShapeBounds,
  getShapeRenderBounds,
  hitTestShape,
} from "./shapeUtils";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const base = {
  id: "shape-1",
  color: "#ffffff",
  strokeWidth: 2,
  strokeStyle: "solid" as const,
  rotation: 0,
};

function pen(points: Point[], overrides: Partial<PenShape> = {}): PenShape {
  return { ...base, type: "pen", points, ...overrides };
}

function rect(
  x: number,
  y: number,
  width: number,
  height: number,
  overrides: Partial<RectShape> = {},
): RectShape {
  return { ...base, type: "rect", x, y, width, height, ...overrides };
}

function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  overrides: Partial<EllipseShape> = {},
): EllipseShape {
  return { ...base, type: "ellipse", cx, cy, rx, ry, ...overrides };
}

function line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  overrides: Partial<LineShape> = {},
): LineShape {
  return { ...base, type: "line", x1, y1, x2, y2, ...overrides };
}

function text(
  x: number,
  y: number,
  value: string,
  fontSize = 20,
  overrides: Partial<TextShape> = {},
): TextShape {
  return { ...base, type: "text", x, y, text: value, fontSize, ...overrides };
}

function sticker(
  x: number,
  y: number,
  size: number,
  overrides: Partial<StickerShape> = {},
): StickerShape {
  return {
    ...base,
    type: "sticker",
    stickerId: "heart-cat",
    x,
    y,
    size,
    ...overrides,
  };
}

/** Rotate `p` around `origin` by `deg` degrees (screen coordinates, y-down). */
function rotate(p: Point, origin: Point, deg: number): Point {
  const rad = (deg * Math.PI) / 180;
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  return {
    x: origin.x + dx * Math.cos(rad) - dy * Math.sin(rad),
    y: origin.y + dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

// ---------------------------------------------------------------------------
// getShapeBounds
// ---------------------------------------------------------------------------

describe("getShapeBounds", () => {
  test("returns null for an empty pen stroke", () => {
    expect(getShapeBounds(pen([]))).toBeNull();
  });

  test("computes the pen bounding box from all points", () => {
    const bounds = getShapeBounds(
      pen([
        { x: 10, y: 20 },
        { x: -5, y: 8 },
        { x: 30, y: -12 },
        { x: 4, y: 11 },
      ]),
    );
    expect(bounds).toEqual({ x: -5, y: -12, width: 35, height: 32 });
  });

  test("a pen stroke that never moves has a 1px box", () => {
    expect(
      getShapeBounds(
        pen([
          { x: 7, y: 7 },
          { x: 7, y: 7 },
        ]),
      ),
    ).toEqual({
      x: 7,
      y: 7,
      width: 1,
      height: 1,
    });
  });

  test("stays correct and does not blow up for very large strokes", () => {
    const n = 20_000;
    const points: Point[] = new Array(n);
    for (let i = 0; i < n; i++) {
      points[i] = { x: Math.sin(i) * 500, y: Math.cos(i * 0.5) * 250 };
    }
    const expected = points.reduce(
      (acc, p) => ({
        minX: Math.min(acc.minX, p.x),
        minY: Math.min(acc.minY, p.y),
        maxX: Math.max(acc.maxX, p.x),
        maxY: Math.max(acc.maxY, p.y),
      }),
      { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
    );
    expect(getShapeBounds(pen(points))).toEqual({
      x: expected.minX,
      y: expected.minY,
      width: expected.maxX - expected.minX,
      height: expected.maxY - expected.minY,
    });
  });

  test("returns the rect box verbatim", () => {
    expect(getShapeBounds(rect(3, 4, 50, 60))).toEqual({
      x: 3,
      y: 4,
      width: 50,
      height: 60,
    });
  });

  test("returns the ellipse bounding box", () => {
    expect(getShapeBounds(ellipse(100, 200, 30, 10))).toEqual({
      x: 70,
      y: 190,
      width: 60,
      height: 20,
    });
  });

  test("normalises a line drawn right-to-left / bottom-to-top", () => {
    expect(getShapeBounds(line(80, 90, 20, 10))).toEqual({
      x: 20,
      y: 10,
      width: 60,
      height: 80,
    });
  });

  test("degenerate axis-aligned line keeps a 1px box", () => {
    expect(getShapeBounds(line(5, 5, 5, 5))).toEqual({
      x: 5,
      y: 5,
      width: 1,
      height: 1,
    });
  });

  test("estimates the text box from font size and character count", () => {
    expect(getShapeBounds(text(10, 50, "hello", 20))).toEqual({
      x: 10,
      y: 30,
      width: 5 * 20 * 0.6,
      height: 20 * 1.4,
    });
  });
});

// ---------------------------------------------------------------------------
// hitTestShape
// ---------------------------------------------------------------------------

describe("hitTestShape", () => {
  test("hits inside a rect and misses outside it", () => {
    const shape = rect(0, 0, 100, 100);
    expect(hitTestShape(shape, { x: 50, y: 50 })).toBe(true);
    expect(hitTestShape(shape, { x: 100, y: 100 })).toBe(true);
    expect(hitTestShape(shape, { x: 120, y: 50 })).toBe(false);
    expect(hitTestShape(shape, { x: 50, y: -20 })).toBe(false);
  });

  test("uses the stroke width as a minimum hit padding on rect borders", () => {
    const thin = rect(0, 0, 100, 100, { strokeWidth: 1 });
    // 8px of padding is the floor, so 9px outside is a miss.
    expect(hitTestShape(thin, { x: 104, y: 50 })).toBe(true);
    expect(hitTestShape(thin, { x: 109, y: 50 })).toBe(false);

    const thick = rect(0, 0, 100, 100, { strokeWidth: 20 });
    // A 20px stroke widens the tolerance beyond the 8px floor.
    expect(hitTestShape(thick, { x: 115, y: 50 })).toBe(true);
    expect(hitTestShape(thick, { x: 125, y: 50 })).toBe(false);
  });

  test("hits an ellipse at its centre and within its padded edge", () => {
    const shape = ellipse(50, 50, 40, 20);
    expect(hitTestShape(shape, { x: 50, y: 50 })).toBe(true);
    expect(hitTestShape(shape, { x: 88, y: 50 })).toBe(true);
    expect(hitTestShape(shape, { x: 50, y: 78 })).toBe(true);
    expect(hitTestShape(shape, { x: 100, y: 50 })).toBe(false);
    expect(hitTestShape(shape, { x: 50, y: 85 })).toBe(false);
  });

  test("hits near a line segment, not beyond its endpoints", () => {
    const shape = line(0, 0, 100, 0);
    expect(hitTestShape(shape, { x: 50, y: 5 })).toBe(true);
    expect(hitTestShape(shape, { x: 50, y: 12 })).toBe(false);
    // Perpendicular distance is clamped past the end of the segment.
    expect(hitTestShape(shape, { x: 160, y: 0 })).toBe(false);
    expect(hitTestShape(shape, { x: 106, y: 0 })).toBe(true);
  });

  test("hits near a pen segment and misses off-stroke space", () => {
    const shape = pen([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 50 },
    ]);
    expect(hitTestShape(shape, { x: 25, y: 3 })).toBe(true);
    expect(hitTestShape(shape, { x: 50, y: 25 })).toBe(true);
    expect(hitTestShape(shape, { x: 10, y: 40 })).toBe(false);
    expect(hitTestShape(shape, { x: 90, y: 90 })).toBe(false);
  });

  test("hits inside the text bounds and misses outside", () => {
    const shape = text(10, 50, "hello", 20);
    expect(hitTestShape(shape, { x: 40, y: 40 })).toBe(true);
    expect(hitTestShape(shape, { x: 200, y: 40 })).toBe(false);
    expect(hitTestShape(shape, { x: 40, y: 200 })).toBe(false);
  });

  test("rotates the probe into the shape's local space", () => {
    const shape = rect(0, 0, 100, 100, { rotation: 90 });
    const centre = { x: 50, y: 50 };

    // A point just inside the top edge of the rotated square is a hit.
    expect(hitTestShape(shape, rotate({ x: 50, y: 2 }, centre, 90))).toBe(true);
    // A point well outside the rotated square is a miss, even though it would
    // be inside the un-rotated box.
    expect(hitTestShape(shape, rotate({ x: 50, y: -40 }, centre, 90))).toBe(
      false,
    );
  });

  test("boundary hits are invariant under rotation", () => {
    const side = 120;
    for (const rotation of [0, 30, 45, 90, 137, 180, 270, 359]) {
      const shape = rect(0, 0, side, side, { rotation });
      const centre = { x: side / 2, y: side / 2 };
      const onBorder = rotate({ x: side / 2, y: 0 }, centre, rotation);
      const farOutside = rotate({ x: side / 2, y: -500 }, centre, rotation);

      expect(hitTestShape(shape, onBorder)).toBe(true);
      expect(hitTestShape(shape, farOutside)).toBe(false);
    }
  });

  test("round-trips every shape type through a miss far away", () => {
    const shapes: Shape[] = [
      pen([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ]),
      rect(0, 0, 10, 10),
      ellipse(5, 5, 5, 5),
      line(0, 0, 10, 10),
      text(0, 10, "x", 12),
    ];
    for (const shape of shapes) {
      expect(hitTestShape(shape, { x: 1000, y: 1000 })).toBe(false);
    }
  });

  test("render bounds include rotation so export does not crop corners", () => {
    const rotated = getShapeRenderBounds(rect(0, 0, 100, 20, { rotation: 90 }));
    expect(rotated).not.toBeNull();
    expect(rotated!.width).toBeCloseTo(20);
    expect(rotated!.height).toBeCloseTo(100);
    // Same centre as the unrotated box (50, 10).
    expect(rotated!.x).toBeCloseTo(40);
    expect(rotated!.y).toBeCloseTo(-40);
  });

  test("render bounds match plain bounds when there is no rotation", () => {
    const shape = rect(3, 4, 10, 20);
    expect(getShapeRenderBounds(shape)).toEqual(getShapeBounds(shape));
  });

  test("sticker bounds are its square box, hit-tested through rotation", () => {
    const shape = sticker(10, 20, 100);
    expect(getShapeBounds(shape)).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 100,
    });
    expect(hitTestShape(shape, { x: 60, y: 70 })).toBe(true);
    expect(hitTestShape(shape, { x: 300, y: 300 })).toBe(false);

    // Rotating the sticker keeps its on-screen hit area in sync.
    const rotated = sticker(0, 0, 100, { rotation: 45 });
    expect(hitTestShape(rotated, { x: 50, y: 50 })).toBe(true);
    expect(hitTestShape(rotated, { x: 99, y: 1 })).toBe(false);
  });
});
