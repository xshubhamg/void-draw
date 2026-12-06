import {
  Shape,
  PenShape,
  RectShape,
  EllipseShape,
  LineShape,
  TextShape,
  Point,
} from "./types";
import type { Bounds } from "./viewport";
import { renderSticker } from "./stickerRender";

export function renderShape(ctx: CanvasRenderingContext2D, shape: Shape) {
  ctx.save();

  const bounds = getShapeBounds(shape);
  if (bounds) {
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((shape.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  ctx.strokeStyle = shape.color;
  ctx.fillStyle = shape.color;
  ctx.lineWidth = shape.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (shape.strokeStyle === "dashed") {
    ctx.setLineDash([shape.strokeWidth * 3, shape.strokeWidth * 2]);
  } else if (shape.strokeStyle === "dotted") {
    ctx.setLineDash([1, shape.strokeWidth * 2]);
  } else {
    ctx.setLineDash([]);
  }

  switch (shape.type) {
    case "pen":
      renderPen(ctx, shape);
      break;
    case "rect":
      renderRect(ctx, shape);
      break;
    case "ellipse":
      renderEllipse(ctx, shape);
      break;
    case "line":
      renderLine(ctx, shape);
      break;
    case "text":
      renderText(ctx, shape);
      break;
    case "sticker":
      renderSticker(ctx, shape);
      break;
  }

  ctx.restore();
}

function renderPen(ctx: CanvasRenderingContext2D, shape: PenShape) {
  if (shape.points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(shape.points[0].x, shape.points[0].y);
  for (let i = 1; i < shape.points.length - 1; i++) {
    const mx = (shape.points[i].x + shape.points[i + 1].x) / 2;
    const my = (shape.points[i].y + shape.points[i + 1].y) / 2;
    ctx.quadraticCurveTo(shape.points[i].x, shape.points[i].y, mx, my);
  }
  ctx.lineTo(
    shape.points[shape.points.length - 1].x,
    shape.points[shape.points.length - 1].y,
  );
  ctx.stroke();
}

function renderRect(ctx: CanvasRenderingContext2D, shape: RectShape) {
  ctx.beginPath();
  ctx.roundRect(shape.x, shape.y, shape.width, shape.height, 4);
  ctx.stroke();
}

function renderEllipse(ctx: CanvasRenderingContext2D, shape: EllipseShape) {
  ctx.beginPath();
  ctx.ellipse(
    shape.cx,
    shape.cy,
    Math.max(1, shape.rx),
    Math.max(1, shape.ry),
    0,
    0,
    Math.PI * 2,
  );
  ctx.stroke();
}

function renderLine(ctx: CanvasRenderingContext2D, shape: LineShape) {
  ctx.beginPath();
  ctx.moveTo(shape.x1, shape.y1);
  ctx.lineTo(shape.x2, shape.y2);
  ctx.stroke();
}

function renderText(ctx: CanvasRenderingContext2D, shape: TextShape) {
  const families = {
    sans: '"Inter var", Inter, sans-serif',
    serif: "Georgia, serif",
    mono: "ui-monospace, monospace",
    handwritten: '"Comic Sans MS", cursive',
  };
  const family =
    families[shape.fontFamily as keyof typeof families] || families.sans;
  ctx.font = `${shape.fontSize}px ${family}`;
  ctx.fillStyle = shape.color;
  ctx.fillText(shape.text, shape.x, shape.y);
}

export function getShapeBounds(
  shape: Shape,
): { x: number; y: number; width: number; height: number } | null {
  switch (shape.type) {
    case "pen": {
      const points = shape.points;
      const n = points.length;
      if (n === 0) return null;
      // Single pass, no intermediate arrays. The previous implementation built
      // two arrays with `.map()` and expanded them into `Math.min/Math.max`,
      // which allocated O(n) per call and dominated freehand hit-testing.
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < n; i++) {
        const p = points[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      return {
        x: minX,
        y: minY,
        width: maxX - minX || 1,
        height: maxY - minY || 1,
      };
    }
    case "rect":
      return {
        x: shape.x,
        y: shape.y,
        width: shape.width,
        height: shape.height,
      };
    case "ellipse":
      return {
        x: shape.cx - shape.rx,
        y: shape.cy - shape.ry,
        width: shape.rx * 2,
        height: shape.ry * 2,
      };
    case "line": {
      const minX = Math.min(shape.x1, shape.x2);
      const minY = Math.min(shape.y1, shape.y2);
      const maxX = Math.max(shape.x1, shape.x2);
      const maxY = Math.max(shape.y1, shape.y2);
      return {
        x: minX,
        y: minY,
        width: maxX - minX || 1,
        height: maxY - minY || 1,
      };
    }
    case "text":
      return {
        x: shape.x,
        y: shape.y - shape.fontSize,
        width: shape.text.length * shape.fontSize * 0.6,
        height: shape.fontSize * 1.4,
      };
    case "sticker":
      return {
        x: shape.x,
        y: shape.y,
        width: shape.size,
        height: shape.size,
      };
  }
}

/**
 * Axis-aligned bounds of the shape as it actually renders, including rotation.
 * Used by export, where the unrotated bounds would crop rotated corners.
 */
export function getShapeRenderBounds(shape: Shape): Bounds | null {
  const bounds = getShapeBounds(shape);
  if (!bounds) return null;
  const rad = (shape.rotation * Math.PI) / 180;
  if (!rad) return bounds;
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const halfW =
    (Math.abs(bounds.width * Math.cos(rad)) +
      Math.abs(bounds.height * Math.sin(rad))) /
    2;
  const halfH =
    (Math.abs(bounds.width * Math.sin(rad)) +
      Math.abs(bounds.height * Math.cos(rad))) /
    2;
  return { x: cx - halfW, y: cy - halfH, width: halfW * 2, height: halfH * 2 };
}

export function hitTestShape(shape: Shape, pt: Point): boolean {
  const bounds = getShapeBounds(shape);
  if (!bounds) return false;

  // Rotate point into shape's local space
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const rad = -(shape.rotation * Math.PI) / 180;
  const dx = pt.x - cx;
  const dy = pt.y - cy;
  const lx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
  const lpt = { x: lx, y: ly };

  const pad = Math.max(8, shape.strokeWidth);

  switch (shape.type) {
    case "pen": {
      for (let i = 0; i < shape.points.length - 1; i++) {
        if (distToSegment(lpt, shape.points[i], shape.points[i + 1]) < pad)
          return true;
      }
      return false;
    }
    case "rect": {
      const { x, y, width, height } = shape;
      // Check if near border
      const inX = lpt.x >= x - pad && lpt.x <= x + width + pad;
      const inY = lpt.y >= y - pad && lpt.y <= y + height + pad;
      if (!inX || !inY) return false;
      const nearLeft = Math.abs(lpt.x - x) < pad;
      const nearRight = Math.abs(lpt.x - (x + width)) < pad;
      const nearTop = Math.abs(lpt.y - y) < pad;
      const nearBottom = Math.abs(lpt.y - (y + height)) < pad;
      return (
        nearLeft ||
        nearRight ||
        nearTop ||
        nearBottom ||
        (lpt.x >= x && lpt.x <= x + width && lpt.y >= y && lpt.y <= y + height)
      );
    }
    case "ellipse": {
      const nx = (lpt.x - shape.cx) / (shape.rx + pad);
      const ny = (lpt.y - shape.cy) / (shape.ry + pad);
      return nx * nx + ny * ny <= 1;
    }
    case "line":
      return (
        distToSegment(
          lpt,
          { x: shape.x1, y: shape.y1 },
          { x: shape.x2, y: shape.y2 },
        ) < pad
      );
    case "text": {
      const { x, y, width, height } = bounds;
      return (
        lpt.x >= x - pad &&
        lpt.x <= x + width + pad &&
        lpt.y >= y - pad &&
        lpt.y <= y + height + pad
      );
    }
    case "sticker": {
      const { x, y, size } = shape;
      return (
        lpt.x >= x - pad &&
        lpt.x <= x + size + pad &&
        lpt.y >= y - pad &&
        lpt.y <= y + size + pad
      );
    }
  }
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
