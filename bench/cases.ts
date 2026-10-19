/**
 * Deterministic benchmark workloads shared by the benchmark runner and the
 * performance regression tests. Everything is seeded so two runs exercise
 * byte-for-byte identical data.
 */
import {
  EllipseShape,
  LineShape,
  PenShape,
  Point,
  RectShape,
  Shape,
  TextShape,
} from "../src/canvas/types";
import { getShapeBounds, hitTestShape, renderShape } from "../src/canvas/shapeUtils";
import {
  canvasReducer,
  initialCanvasState,
  type CanvasState,
} from "../src/canvas/canvasReducer";
import { consume } from "./harness";
import { referencePenBounds } from "./reference";

export interface BenchCase {
  name: string;
  fn: () => void;
}

// --- Deterministic data ----------------------------------------------------

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/** `n` pseudo-random points, identical for a given (n, seed). */
export function penPoints(n: number, seed = 1337): Point[] {
  const rand = lcg(seed);
  const points: Point[] = new Array(n);
  for (let i = 0; i < n; i++) {
    points[i] = { x: rand() * 1000, y: rand() * 1000 };
  }
  return points;
}

const base = {
  color: "#e5e7eb",
  strokeWidth: 2,
  strokeStyle: "solid" as const,
  rotation: 0,
};

export function makePen(points: Point[], id = "pen"): PenShape {
  return { ...base, id, type: "pen", points };
}

export function makeRect(id = "rect"): RectShape {
  return { ...base, id, type: "rect", x: 40, y: 40, width: 200, height: 120 };
}

export function makeEllipse(id = "ellipse"): EllipseShape {
  return { ...base, id, type: "ellipse", cx: 150, cy: 150, rx: 90, ry: 45 };
}

export function makeLine(id = "line"): LineShape {
  return { ...base, id, type: "line", x1: 10, y1: 10, x2: 300, y2: 220 };
}

export function makeText(id = "text"): TextShape {
  return {
    ...base,
    id,
    type: "text",
    x: 20,
    y: 60,
    text: "The quick brown fox jumps over the lazy dog",
    fontSize: 20,
    fontFamily: "sans",
  };
}

// --- Result absorption (prevents dead-code elimination) --------------------

function absorbBounds(shape: Shape): void {
  const b = getShapeBounds(shape);
  consume(b ? b.x + b.y + b.width + b.height : 0);
}

function absorbHit(shape: Shape, pt: Point): void {
  consume(hitTestShape(shape, pt) ? 1 : 0);
}

/**
 * A no-op 2D context. It exists to measure the pure JavaScript overhead of the
 * render path (path construction, rotation, styling) without a real rasteriser.
 */
export function createMockContext() {
  let ops = 0;
  const noop = () => {
    ops++;
  };
  const ctx = {
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    setLineDash: noop,
    beginPath: noop,
    moveTo: noop,
    quadraticCurveTo: noop,
    lineTo: noop,
    stroke: noop,
    roundRect: noop,
    ellipse: noop,
    fillText: noop,
    fill: noop,
    rect: noop,
    arc: noop,
    clearRect: noop,
    strokeStyle: "" as string,
    fillStyle: "" as string,
    lineWidth: 1 as number,
    lineCap: "" as CanvasLineCap,
    lineJoin: "" as CanvasLineJoin,
    font: "" as string,
    opCount: () => ops,
  };
  return ctx as unknown as CanvasRenderingContext2D & { opCount(): number };
}

// --- Case definitions ------------------------------------------------------

function reducerSeed(count: number): CanvasState {
  const shapes: Shape[] = new Array(count);
  for (let i = 0; i < count; i++) {
    // Spread the rects out so the dataset is not a thousand overlapping points.
    shapes[i] = {
      ...makeRect(`rect-${i}`),
      x: (i % 40) * 30,
      y: Math.floor(i / 40) * 30,
    };
  }
  return { ...initialCanvasState, shapes, history: [shapes], historyIndex: 0 };
}

export function buildCases(): BenchCase[] {
  const pen100 = makePen(penPoints(100), "pen-100");
  const pen1k = makePen(penPoints(1_000), "pen-1k");
  const pen10k = makePen(penPoints(10_000), "pen-10k");
  const points1k = pen1k.points;
  const rect = makeRect();
  const rectRotated = { ...rect, rotation: 45 };
  const ellipse = makeEllipse();
  const line = makeLine();
  const text = makeText();
  const probe = { x: 500, y: 500 };
  const probeOnRect = { x: 40, y: 40 };

  const mixed: Shape[] = [pen100, rect, ellipse, line, text];
  const mixed100: Shape[] = new Array(100);
  for (let i = 0; i < mixed100.length; i++) mixed100[i] = mixed[i % mixed.length];
  const mockCtx = createMockContext();

  const seeded1k = reducerSeed(1_000);
  const selected1k: CanvasState = { ...seeded1k, selectedId: seeded1k.shapes[500].id };
  const undoable1k: CanvasState = {
    ...seeded1k,
    history: [[], seeded1k.shapes],
    historyIndex: 1,
  };

  return [
    // Bounds -----------------------------------------------------------------
    { name: "getShapeBounds/pen/n=100", fn: () => absorbBounds(pen100) },
    { name: "getShapeBounds/pen/n=1_000", fn: () => absorbBounds(pen1k) },
    { name: "getShapeBounds/pen/n=10_000", fn: () => absorbBounds(pen10k) },
    { name: "getShapeBounds/rect", fn: () => absorbBounds(rect) },
    { name: "getShapeBounds/ellipse", fn: () => absorbBounds(ellipse) },
    { name: "getShapeBounds/line", fn: () => absorbBounds(line) },
    { name: "getShapeBounds/text", fn: () => absorbBounds(text) },
    {
      name: "getShapeBounds/mixed/100",
      fn: () => {
        for (let i = 0; i < mixed100.length; i++) absorbBounds(mixed100[i]);
      },
    },

    // Reference (pre-optimization) implementation, for speedup ratios ---------
    {
      name: "reference/getShapeBounds/pen/n=100",
      fn: () => {
        const b = referencePenBounds(pen100.points);
        consume(b ? b.width + b.height : 0);
      },
    },
    {
      name: "reference/getShapeBounds/pen/n=1_000",
      fn: () => {
        const b = referencePenBounds(points1k);
        consume(b ? b.width + b.height : 0);
      },
    },
    {
      name: "reference/getShapeBounds/pen/n=10_000",
      fn: () => {
        const b = referencePenBounds(pen10k.points);
        consume(b ? b.width + b.height : 0);
      },
    },

    // Hit testing ------------------------------------------------------------
    {
      name: "hitTestShape/pen/n=1_000",
      fn: () => absorbHit(pen1k, probeOnRect),
    },
    { name: "hitTestShape/rect", fn: () => absorbHit(rect, probeOnRect) },
    {
      name: "hitTestShape/rect/rotation=45",
      fn: () => absorbHit(rectRotated, probeOnRect),
    },
    { name: "hitTestShape/ellipse", fn: () => absorbHit(ellipse, probe) },
    { name: "hitTestShape/line", fn: () => absorbHit(line, probe) },
    { name: "hitTestShape/text", fn: () => absorbHit(text, probe) },
    {
      name: "hitTestShape/mixed/100",
      fn: () => {
        for (let i = 0; i < mixed100.length; i++) absorbHit(mixed100[i], probe);
      },
    },

    // Rendering (mocked context: JS overhead only) ---------------------------
    {
      name: "renderShape/pen/n=1_000",
      fn: () => {
        renderShape(mockCtx, pen1k);
        consume(mockCtx.opCount());
      },
    },
    {
      name: "renderShape/mixed/5",
      fn: () => {
        for (let i = 0; i < mixed.length; i++) renderShape(mockCtx, mixed[i]);
        consume(mockCtx.opCount());
      },
    },

    // State / history --------------------------------------------------------
    {
      name: "canvasReducer/PUSH_HISTORY/n=1_000",
      fn: () => consume(canvasReducer(seeded1k, { type: "PUSH_HISTORY", shapes: seeded1k.shapes }).historyIndex),
    },
    {
      name: "canvasReducer/UNDO/n=1_000",
      fn: () => consume(canvasReducer(undoable1k, { type: "UNDO" }).shapes.length),
    },
    {
      name: "canvasReducer/DELETE_SELECTED/n=1_000",
      fn: () => consume(canvasReducer(selected1k, { type: "DELETE_SELECTED" }).shapes.length),
    },
  ];
}
