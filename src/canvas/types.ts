export type Tool =
  "select" | "pen" | "rect" | "ellipse" | "line" | "text" | "eraser";

export interface Color {
  name: string;
  value: string;
}

export interface StrokeWidth {
  label: string;
  value: number;
}

export interface Point {
  x: number;
  y: number;
}

export type ShapeType =
  "pen" | "rect" | "ellipse" | "line" | "text" | "sticker";
export type StrokeStyle = "solid" | "dashed" | "dotted";

interface BaseShape {
  id: string;
  type: ShapeType;
  color: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  rotation: number;
  /** Z-order. Higher draws on top; the shapes array is kept sorted by it. */
  order?: number;
}

export interface PenShape extends BaseShape {
  type: "pen";
  points: Point[];
}

export interface RectShape extends BaseShape {
  type: "rect";
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EllipseShape extends BaseShape {
  type: "ellipse";
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface LineShape extends BaseShape {
  type: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TextShape extends BaseShape {
  type: "text";
  x: number;
  y: number;
  text: string;
  fontSize: number;
  fontFamily?: string;
}

export interface StickerShape extends BaseShape {
  type: "sticker";
  /** Id from the trazo-stickers catalog, e.g. "heart-cat". */
  stickerId: string;
  x: number;
  y: number;
  /** Square side length in world units. */
  size: number;
}

export type Shape =
  PenShape | RectShape | EllipseShape | LineShape | TextShape | StickerShape;

export type FontStyle = "sans" | "serif" | "mono" | "handwritten";
export type BackgroundPattern = "dots" | "lines" | "none";
export type Theme = "dark" | "light";

export interface UserPreferences {
  showGrid: boolean;
  gridSize: number;
  snapToGrid: boolean;
  defaultFont: FontStyle;
  defaultStrokeStyle: StrokeStyle;
  backgroundPattern: BackgroundPattern;
  autoSave: boolean;
  theme?: Theme;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  showGrid: true,
  gridSize: 24,
  snapToGrid: false,
  defaultFont: "sans",
  defaultStrokeStyle: "solid",
  backgroundPattern: "dots",
  autoSave: true,
  theme: "dark",
};

export type SaveStatus = "idle" | "saving" | "saved" | "error";
