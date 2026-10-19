import { Point } from "../src/canvas/types";

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The pre-optimization `getShapeBounds` pen branch, kept verbatim.
 *
 * The production implementation used to build two arrays with `.map()` and
 * spread them into `Math.min` / `Math.max` on every call. Benchmarks and
 * regression tests run this alongside the current implementation to prove the
 * single-pass version keeps its lead. Do not "fix" this file — its slowness is
 * the point.
 */
export function referencePenBounds(points: readonly Point[]): Bounds | null {
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, width: maxX - minX || 1, height: maxY - minY || 1 };
}
