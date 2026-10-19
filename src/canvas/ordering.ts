import { Shape } from "./types";

/**
 * Z-order model.
 *
 * Each shape carries a numeric `order`, and the `shapes` array is always kept
 * sorted by it. Rendering walks the array, so later indices draw on top.
 * Persisting `order` on the shape (inside its stored `data`) means z-order
 * survives a reload without a schema change.
 *
 * Re-ordering only rewrites the orders that actually change, so moving one
 * shape forward is a one- or two-shape write rather than a full rewrite.
 */

export type ReorderMode = "forward" | "backward" | "front" | "back";

/** Shapes without an order sort last (on top). */
export function compareOrder(a: Shape, b: Shape): number {
  return (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY);
}

/** A copy of `shapes` sorted by order. Stable, so equal/missing orders keep their place. */
export function sortByOrder(shapes: readonly Shape[]): Shape[] {
  return [...shapes].sort(compareOrder);
}

/**
 * Give shapes loaded from storage a defined order. Shapes without one inherit
 * their index, which is the position storage returned them in — creation order
 * for the cloud and insertion order for local. Drawings saved before z-order
 * existed therefore keep their exact appearance.
 */
export function normalizeLoadedOrder(shapes: readonly Shape[]): Shape[] {
  const seeded = shapes.map((s, i) => (typeof s.order === "number" ? s : { ...s, order: i }));
  return sortByOrder(seeded);
}

/** The order a newly added shape should take, so it lands on top. */
export function nextOrder(shapes: readonly Shape[]): number {
  let max = -1;
  for (const s of shapes) {
    if (typeof s.order === "number" && s.order > max) max = s.order;
  }
  return max + 1;
}

/** Move one step towards the front. Returns null when `id` is missing or already on top. */
export function bringForward(shapes: readonly Shape[], id: string): Shape[] | null {
  const sorted = sortByOrder(shapes);
  const i = sorted.findIndex((s) => s.id === id);
  if (i < 0 || i === sorted.length - 1) return null;
  const a = sorted[i];
  const b = sorted[i + 1];
  const next = [...sorted];
  next[i] = { ...a, order: b.order ?? i + 1 };
  next[i + 1] = { ...b, order: a.order ?? i };
  return sortByOrder(next);
}

/** Move one step towards the back. Returns null when `id` is missing or already at the bottom. */
export function sendBackward(shapes: readonly Shape[], id: string): Shape[] | null {
  const sorted = sortByOrder(shapes);
  const i = sorted.findIndex((s) => s.id === id);
  if (i <= 0) return null;
  const a = sorted[i];
  const b = sorted[i - 1];
  const next = [...sorted];
  next[i] = { ...a, order: b.order ?? i - 1 };
  next[i - 1] = { ...b, order: a.order ?? i };
  return sortByOrder(next);
}

/** Move all the way to the front. Returns null when already there. */
export function bringToFront(shapes: readonly Shape[], id: string): Shape[] | null {
  const sorted = sortByOrder(shapes);
  const i = sorted.findIndex((s) => s.id === id);
  if (i < 0 || i === sorted.length - 1) return null;
  const top = sorted[sorted.length - 1];
  const next = [...sorted];
  next[i] = { ...next[i], order: (top.order ?? sorted.length - 1) + 1 };
  return sortByOrder(next);
}

/** Move all the way to the back. Returns null when already there. */
export function sendToBack(shapes: readonly Shape[], id: string): Shape[] | null {
  const sorted = sortByOrder(shapes);
  const i = sorted.findIndex((s) => s.id === id);
  if (i <= 0) return null;
  const bottom = sorted[0];
  const next = [...sorted];
  next[i] = { ...next[i], order: (bottom.order ?? 0) - 1 };
  return sortByOrder(next);
}

/** Apply a re-order command, returning the new array or null when nothing moved. */
export function reorder(shapes: readonly Shape[], id: string, mode: ReorderMode): Shape[] | null {
  switch (mode) {
    case "forward":
      return bringForward(shapes, id);
    case "backward":
      return sendBackward(shapes, id);
    case "front":
      return bringToFront(shapes, id);
    case "back":
      return sendToBack(shapes, id);
  }
}
