import { describe, expect, test } from "bun:test";
import {
  DEFAULT_VIEWPORT,
  MAX_SCALE,
  MIN_SCALE,
  clampScale,
  fitToContent,
  getContentBounds,
  getVisibleWorldBounds,
  isShapeVisible,
  panBy,
  screenToWorld,
  setScaleAt,
  worldToScreen,
  zoomAt,
  type Bounds,
  type Viewport,
} from "./viewport";
import { RectShape, Shape } from "./types";

function rect(x: number, y: number, width: number, height: number, id = "r"): RectShape {
  return {
    id,
    type: "rect",
    color: "#fff",
    strokeWidth: 2,
    strokeStyle: "solid",
    rotation: 0,
    x,
    y,
    width,
    height,
  };
}

const vp: Viewport = { x: 40, y: -20, scale: 2 };

describe("viewport transforms", () => {
  test("screenToWorld and worldToScreen are inverses", () => {
    for (const p of [
      { x: 0, y: 0 },
      { x: 123, y: 456 },
      { x: -50, y: 75 },
    ]) {
      const round = worldToScreen(screenToWorld(p, vp), vp);
      expect(round.x).toBeCloseTo(p.x, 6);
      expect(round.y).toBeCloseTo(p.y, 6);
    }
  });

  test("panBy shifts screen offset without changing scale", () => {
    expect(panBy(vp, 10, -5)).toEqual({ x: 50, y: -25, scale: 2 });
  });

  test("clampScale bounds the zoom range", () => {
    expect(clampScale(0.01)).toBe(MIN_SCALE);
    expect(clampScale(100)).toBe(MAX_SCALE);
    expect(clampScale(1.5)).toBe(1.5);
  });
});

describe("zoom", () => {
  test("zoomAt keeps the world point under the anchor fixed", () => {
    const anchor = { x: 300, y: 200 };
    const worldBefore = screenToWorld(anchor, vp);
    const zoomed = zoomAt(vp, anchor, 1.5);

    expect(zoomed.scale).toBeCloseTo(3, 6);
    const screenAfter = worldToScreen(worldBefore, zoomed);
    expect(screenAfter.x).toBeCloseTo(anchor.x, 6);
    expect(screenAfter.y).toBeCloseTo(anchor.y, 6);
  });

  test("zoomAt clamps and becomes a no-op at the limit", () => {
    const atMax: Viewport = { x: 0, y: 0, scale: MAX_SCALE };
    expect(zoomAt(atMax, { x: 10, y: 10 }, 2)).toBe(atMax);

    const zoomed = zoomAt({ x: 0, y: 0, scale: 1 }, { x: 0, y: 0 }, 1000);
    expect(zoomed.scale).toBe(MAX_SCALE);
  });

  test("setScaleAt is exactly zoomAt with an absolute scale", () => {
    const anchor = { x: 12, y: 34 };
    expect(setScaleAt(vp, anchor, 3)).toEqual(zoomAt(vp, anchor, 1.5));
  });
});

describe("getVisibleWorldBounds", () => {
  test("maps the viewport rectangle back to world space", () => {
    const bounds = getVisibleWorldBounds(vp, { width: 200, height: 100 });
    expect(bounds.x).toBeCloseTo(-20, 6);
    expect(bounds.y).toBeCloseTo(10, 6);
    expect(bounds.width).toBeCloseTo(100, 6);
    expect(bounds.height).toBeCloseTo(50, 6);
  });
});

describe("getContentBounds", () => {
  test("returns null with no shapes", () => {
    expect(getContentBounds([])).toBeNull();
  });

  test("encloses every shape", () => {
    const shapes: Shape[] = [rect(0, 0, 100, 50), rect(200, -80, 40, 40, "r2")];
    expect(getContentBounds(shapes)).toEqual({
      x: 0,
      y: -80,
      width: 240,
      height: 130,
    });
  });
});

describe("isShapeVisible", () => {
  const view: Bounds = { x: 0, y: 0, width: 200, height: 200 };

  test("shows shapes overlapping the view", () => {
    expect(isShapeVisible(rect(50, 50, 20, 20), view)).toBe(true);
    expect(isShapeVisible(rect(-10, -10, 20, 20), view)).toBe(true);
  });

  test("culls shapes far outside the view", () => {
    expect(isShapeVisible(rect(1000, 1000, 20, 20), view)).toBe(false);
  });

  test("keeps rotated shapes that render into view", () => {
    // A wide, short rect rotated 90 degrees about its centre reaches down from
    // its (unrotated) bounds, so a naive AABB test could wrongly cull it.
    const shape: Shape = { ...rect(0, -40, 200, 20), rotation: 90 };
    expect(isShapeVisible(shape, view)).toBe(true);
  });
});

describe("fitToContent", () => {
  test("falls back to the default viewport without content or size", () => {
    expect(fitToContent(null, { width: 100, height: 100 })).toEqual(DEFAULT_VIEWPORT);
    expect(fitToContent({ x: 0, y: 0, width: 10, height: 10 }, { width: 0, height: 0 })).toEqual(
      DEFAULT_VIEWPORT,
    );
  });

  test("centres content and scales to fit with padding", () => {
    const content: Bounds = { x: 0, y: 0, width: 400, height: 200 };
    const size = { width: 200, height: 200 };
    const fitted = fitToContent(content, size, 0);

    // Width-constrained: 200/400 = 0.5.
    expect(fitted.scale).toBeCloseTo(0.5, 6);
    const centre = worldToScreen(
      { x: content.x + content.width / 2, y: content.y + content.height / 2 },
      fitted,
    );
    expect(centre.x).toBeCloseTo(100, 6);
    expect(centre.y).toBeCloseTo(100, 6);
  });

  test("respects padding", () => {
    const content: Bounds = { x: 0, y: 0, width: 100, height: 100 };
    const fitted = fitToContent(content, { width: 200, height: 200 }, 50);
    // Available area is 100x100, so scale is 1.
    expect(fitted.scale).toBeCloseTo(1, 6);
  });

  test("clamps to the zoom range for tiny content", () => {
    const fitted = fitToContent({ x: 0, y: 0, width: 1, height: 1 }, { width: 1000, height: 1000 });
    expect(fitted.scale).toBe(MAX_SCALE);
  });
});
