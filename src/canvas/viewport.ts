import { Point, Shape } from "./types";
import { getShapeBounds } from "./shapeUtils";

/**
 * Viewport transform for the infinite canvas.
 *
 * Screen coordinates are CSS pixels relative to the canvas element. World
 * coordinates are the space shapes are authored in (the same space they were
 * stored in before the viewport existed). The mapping is:
 *
 *   screen = world * scale + (x, y)
 */
export interface Viewport {
  x: number;
  y: number;
  scale: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 8;
export const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, scale: 1 };

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function screenToWorld(pt: Point, vp: Viewport): Point {
  return { x: (pt.x - vp.x) / vp.scale, y: (pt.y - vp.y) / vp.scale };
}

export function worldToScreen(pt: Point, vp: Viewport): Point {
  return { x: pt.x * vp.scale + vp.x, y: pt.y * vp.scale + vp.y };
}

export function panBy(vp: Viewport, dx: number, dy: number): Viewport {
  return { ...vp, x: vp.x + dx, y: vp.y + dy };
}

/**
 * Zoom by `factor` while keeping the world point currently under `anchor`
 * (a screen point) fixed on screen.
 */
export function zoomAt(vp: Viewport, anchor: Point, factor: number): Viewport {
  return setScaleAt(vp, anchor, vp.scale * factor);
}

/** Set an absolute scale while keeping `anchor` fixed on screen. */
export function setScaleAt(
  vp: Viewport,
  anchor: Point,
  scale: number,
): Viewport {
  const next = clampScale(scale);
  if (next === vp.scale) return vp;
  const world = screenToWorld(anchor, vp);
  return {
    scale: next,
    x: anchor.x - world.x * next,
    y: anchor.y - world.y * next,
  };
}

/** The rectangle of world space currently visible in a viewport of `size`. */
export function getVisibleWorldBounds(vp: Viewport, size: Size): Bounds {
  const tl = screenToWorld({ x: 0, y: 0 }, vp);
  const br = screenToWorld({ x: size.width, y: size.height }, vp);
  return { x: tl.x, y: tl.y, width: br.x - tl.x, height: br.y - tl.y };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

/** Axis-aligned bounds enclosing every shape, or null when there are none. */
export function getContentBounds(
  shapes: readonly Shape[],
  boundsOf: (shape: Shape) => Bounds | null = getShapeBounds,
): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const shape of shapes) {
    const b = boundsOf(shape);
    if (!b) continue;
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }
  if (minX === Infinity) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX || 1,
    height: maxY - minY || 1,
  };
}

/**
 * Conservative visibility test for culling. A rotated shape can render outside
 * its axis-aligned bounds, so test the circle that circumscribes the bounds
 * against the visible rectangle instead of the rectangle itself.
 */
export function isShapeVisible(shape: Shape, visible: Bounds): boolean {
  const b = getShapeBounds(shape);
  if (!b) return false;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const radius =
    Math.hypot(b.width, b.height) / 2 + Math.abs(shape.strokeWidth) + 2;
  const nx = Math.max(visible.x, Math.min(cx, visible.x + visible.width));
  const ny = Math.max(visible.y, Math.min(cy, visible.y + visible.height));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy <= radius * radius;
}

/** Fit `content` into a viewport of `size`, centred with `padding` screen px. */
export function fitToContent(
  content: Bounds | null,
  size: Size,
  padding = 64,
): Viewport {
  if (!content || size.width <= 0 || size.height <= 0) return DEFAULT_VIEWPORT;
  const pad = Math.max(
    0,
    Math.min(padding, Math.min(size.width, size.height) / 4),
  );
  const availableW = Math.max(1, size.width - pad * 2);
  const availableH = Math.max(1, size.height - pad * 2);
  const scale = clampScale(
    Math.min(availableW / content.width, availableH / content.height),
  );
  const cx = content.x + content.width / 2;
  const cy = content.y + content.height / 2;
  return {
    scale,
    x: size.width / 2 - cx * scale,
    y: size.height / 2 - cy * scale,
  };
}
