import { Shape } from "./types";

/**
 * Pure shape transforms shared by canvas interactions and the
 * duplicate/clipboard commands. Keeping them here instead of inside
 * `Canvas.tsx` keeps the geometry logic in one place and unit-testable.
 */

/** Translate a shape by (dx, dy) without mutating the original. */
export function moveShape(shape: Shape, dx: number, dy: number): Shape {
  switch (shape.type) {
    case "pen":
      return {
        ...shape,
        points: shape.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
    case "rect":
      return { ...shape, x: shape.x + dx, y: shape.y + dy };
    case "ellipse":
      return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy };
    case "line":
      return {
        ...shape,
        x1: shape.x1 + dx,
        y1: shape.y1 + dy,
        x2: shape.x2 + dx,
        y2: shape.y2 + dy,
      };
    case "text":
      return { ...shape, x: shape.x + dx, y: shape.y + dy };
    case "sticker":
      return { ...shape, x: shape.x + dx, y: shape.y + dy };
  }
}

/** Translate many shapes by (dx, dy). */
export function moveShapes(
  shapes: readonly Shape[],
  dx: number,
  dy: number,
): Shape[] {
  return shapes.map((s) => moveShape(s, dx, dy));
}

/**
 * Deep-copy a shape and give it `id`. Freehand points are copied too, so the
 * clone never shares mutable state with the original.
 */
export function cloneShape(shape: Shape, id: string): Shape {
  return { ...moveShape(shape, 0, 0), id };
}

/** Deep-copy many shapes, drawing a fresh id for each from `newId`. */
export function cloneShapes(
  shapes: readonly Shape[],
  newId: () => string,
): Shape[] {
  return shapes.map((s) => cloneShape(s, newId()));
}
