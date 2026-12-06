import {
  useImperativeHandle,
  useRef,
  useState,
  useEffect,
  useCallback,
  MouseEvent,
  TouchEvent,
} from "react";
import {
  Tool,
  Shape,
  Point,
  PenShape,
  RectShape,
  EllipseShape,
  LineShape,
  TextShape,
  UserPreferences,
  StrokeStyle,
  SaveStatus,
} from "./types";
import {
  renderShape,
  getShapeBounds,
  getShapeRenderBounds,
  hitTestShape,
} from "./shapeUtils";
import { cloneShape, cloneShapes, moveShape, moveShapes } from "./shapeOps";
import {
  normalizeLoadedOrder,
  nextOrder,
  reorder,
  type ReorderMode,
} from "./ordering";
import { planRestore } from "./syncPlan";
import { SYNC_DEBOUNCE_MS, retryDelay } from "./syncBackoff";
import {
  Bounds,
  DEFAULT_VIEWPORT,
  Viewport,
  fitToContent,
  getContentBounds,
  getVisibleWorldBounds,
  isShapeVisible,
  panBy,
  screenToWorld,
  setScaleAt,
  worldToScreen,
  zoomAt,
} from "./viewport";
import { Minus, Plus, CornersOut } from "@phosphor-icons/react";
import { useQuery, useMutation, useConvexAuth } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import * as idb from "idb-keyval";
import { CanvasState, CanvasAction } from "./canvasReducer";
import {
  ensureStickers,
  registerSticker,
  useStickerCatalogVersion,
  type StickerDef,
} from "../stickers/catalog";
import type { StickerShape } from "./types";

export interface CanvasRef {
  undo: () => void;
  redo: () => void;
  clear: () => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  copySelected: () => void;
  cutSelected: () => void;
  pasteClipboard: () => void;
  reorder: (mode: ReorderMode) => void;
  retrySave: () => void;
  addSticker: (def: StickerDef) => void;
  exportPDF: (filename?: string) => void;
}

interface CanvasProps {
  drawingId: string | null;
  activeTool: Tool;
  activeColor: string;
  activeStrokeWidth: number;
  activeStrokeStyle: StrokeStyle;
  isDarkMode: boolean;
  preferences: UserPreferences;
  canvasState: CanvasState;
  dispatch: React.Dispatch<CanvasAction>;
  /** Called whenever the save state of the drawing changes. */
  onSaveStatusChange?: (status: SaveStatus) => void;
  /** Called after a successful save, with the timestamp. */
  onSaved?: (at: number) => void;
  ref?: React.Ref<CanvasRef>;
}

type DragMode = "none" | "move" | "resize" | "rotate" | "draw" | "pan";

const HANDLE_SIZE = 8; // screen px
const ROTATE_OFFSET = 24; // screen px
const SELECTION_PAD = 4; // screen px
const CLONE_OFFSET = 16; // world px offset for duplicates and pastes
// shortcut: strokes are capped to keep each shape's document under Convex's
// 1MB limit; raise this or split strokes if longer freehand lines are needed.
const MAX_STROKE_POINTS = 20_000;
// Browser canvases get unreliable past this; export scales down to fit.
const MAX_EXPORT_PX = 8192;

function genId() {
  return Math.random().toString(36).slice(2, 10);
}

function getHandlePositions(
  x: number,
  y: number,
  w: number,
  h: number,
): Point[] {
  return [
    { x, y },
    { x: x + w / 2, y },
    { x: x + w, y },
    { x: x + w, y: y + h / 2 },
    { x: x + w, y: y + h },
    { x: x + w / 2, y: y + h },
    { x, y: y + h },
    { x, y: y + h / 2 },
  ];
}

/** The point a moved shape is aligned by (its top-left / first point). */
function shapeAnchor(shape: Shape): Point {
  switch (shape.type) {
    case "pen":
      return shape.points[0];
    case "ellipse":
      return { x: shape.cx - shape.rx, y: shape.cy - shape.ry };
    case "line":
      return { x: shape.x1, y: shape.y1 };
    default:
      return { x: shape.x, y: shape.y };
  }
}

/** Draw the world-space grid, widened so its density stays screen-stable. */
function drawGrid(
  ctx: CanvasRenderingContext2D,
  visible: Bounds,
  viewport: Viewport,
  preferences: UserPreferences,
  isDarkMode: boolean,
) {
  const color = isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";
  let size = preferences.gridSize;
  // Double the world spacing until cells are at least a few screen px apart, so
  // zooming out never tries to paint hundreds of thousands of grid marks.
  while (size * viewport.scale < 6) size *= 2;

  const startX = Math.floor(visible.x / size) * size;
  const startY = Math.floor(visible.y / size) * size;
  const endX = visible.x + visible.width;
  const endY = visible.y + visible.height;

  if (preferences.backgroundPattern === "dots") {
    ctx.fillStyle = color;
    const radius = 1 / viewport.scale;
    for (let x = startX; x <= endX; x += size) {
      for (let y = startY; y <= endY; y += size) {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (preferences.backgroundPattern === "lines") {
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.5 / viewport.scale;
    for (let x = startX; x <= endX; x += size) {
      ctx.beginPath();
      ctx.moveTo(x, visible.y);
      ctx.lineTo(x, endY);
      ctx.stroke();
    }
    for (let y = startY; y <= endY; y += size) {
      ctx.beginPath();
      ctx.moveTo(visible.x, y);
      ctx.lineTo(endX, y);
      ctx.stroke();
    }
  }
}

/** Draw the selection box and handles at a constant on-screen size. */
function drawSelection(
  ctx: CanvasRenderingContext2D,
  shape: Shape,
  scale: number,
  isDark: boolean,
) {
  const bounds = getShapeBounds(shape);
  if (!bounds) return;
  const { x, y, width, height } = bounds;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const pad = SELECTION_PAD / scale;
  const handle = HANDLE_SIZE / scale;
  const rotateOffset = ROTATE_OFFSET / scale;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((shape.rotation * Math.PI) / 180);
  ctx.translate(-cx, -cy);

  ctx.strokeStyle = "#fca5a5";
  ctx.lineWidth = 1.5 / scale;
  ctx.setLineDash([5 / scale, 3 / scale]);
  ctx.strokeRect(x - pad, y - pad, width + pad * 2, height + pad * 2);
  ctx.setLineDash([]);

  const handles = getHandlePositions(
    x - pad,
    y - pad,
    width + pad * 2,
    height + pad * 2,
  );
  handles.forEach((h) => {
    ctx.fillStyle = isDark ? "#382d39" : "white";
    ctx.strokeStyle = "#fca5a5";
    ctx.lineWidth = 1.5 / scale;
    ctx.beginPath();
    ctx.rect(h.x - handle / 2, h.y - handle / 2, handle, handle);
    ctx.fill();
    ctx.stroke();
  });

  const rotateY = y - pad - rotateOffset;
  ctx.strokeStyle = "#fca5a5";
  ctx.lineWidth = 1.5 / scale;
  ctx.beginPath();
  ctx.moveTo(cx, y - pad);
  ctx.lineTo(cx, rotateY);
  ctx.stroke();

  ctx.fillStyle = "white";
  ctx.strokeStyle = "#fca5a5";
  ctx.lineWidth = 1.5 / scale;
  ctx.beginPath();
  ctx.arc(cx, rotateY, handle / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

interface SceneOptions {
  dimensions: { width: number; height: number; dpr: number };
  viewport: Viewport;
  isDarkMode: boolean;
  preferences: UserPreferences;
  shapes: readonly Shape[];
  selectedId: string | null;
  overlay?: Shape | null;
}

/** Paint grid, culled shapes, an optional in-progress shape, and selection. */
function drawScene(ctx: CanvasRenderingContext2D, opts: SceneOptions) {
  const { dimensions, viewport, isDarkMode, preferences } = opts;
  const dpr = dimensions.dpr || 1;

  // Clear in device space.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, dimensions.width * dpr, dimensions.height * dpr);

  // World -> device pixels.
  ctx.setTransform(
    dpr * viewport.scale,
    0,
    0,
    dpr * viewport.scale,
    dpr * viewport.x,
    dpr * viewport.y,
  );

  const visible = getVisibleWorldBounds(viewport, dimensions);

  if (preferences.showGrid) {
    drawGrid(ctx, visible, viewport, preferences, isDarkMode);
  }

  for (const shape of opts.shapes) {
    if (!isShapeVisible(shape, visible)) continue;
    renderShape(ctx, shape);
  }
  if (opts.overlay) renderShape(ctx, opts.overlay);

  if (opts.selectedId) {
    const shape = opts.shapes.find((s) => s.id === opts.selectedId);
    if (shape) drawSelection(ctx, shape, viewport.scale, isDarkMode);
  }
}

export function Canvas({
  drawingId,
  activeTool,
  activeColor,
  activeStrokeWidth,
  activeStrokeStyle,
  isDarkMode,
  preferences,
  canvasState,
  dispatch,
  onSaveStatusChange,
  onSaved,
  ref,
}: CanvasProps) {
  const canvasEl = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { isAuthenticated } = useConvexAuth();

  // Convex data
  const convexShapes = useQuery(
    api.shapes.getShapes,
    isAuthenticated && drawingId && drawingId !== "local"
      ? { drawingId: drawingId as Id<"drawings"> }
      : "skip",
  );
  const saveShapesConvex = useMutation(api.shapes.saveShapes);
  const deleteShapesConvex = useMutation(api.shapes.deleteShapes);

  const { shapes, history, historyIndex, selectedId } = canvasState;
  const catalogVersion = useStickerCatalogVersion();

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [textInput, setTextInput] = useState("");
  const [textPos, setTextPos] = useState<Point>({ x: 0, y: 0 });
  const [dimensions, setDimensions] = useState({ width: 0, height: 0, dpr: 1 });
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT);
  const [spaceDown, setSpaceDown] = useState(false);
  const textInputRef = useRef<HTMLInputElement>(null);

  // Syncing logic refs
  const pendingSaves = useRef<Map<string, Shape>>(new Map());
  const pendingDeletes = useRef<Set<string>>(new Set());
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const retryAttempt = useRef(0);
  // One sync at a time: overlapping read-modify-writes on IndexedDB (or a
  // clear racing a debounced save) would otherwise overwrite each other.
  const syncInFlight = useRef(false);
  const syncAgain = useRef(false);
  // Lets the debounce and the retry timer call the latest sync function
  // without depending on it, which would be circular.
  const syncRef = useRef<() => Promise<void>>(async () => {});

  const syncToStorage = useCallback(async () => {
    if (syncInFlight.current) {
      syncAgain.current = true;
      return;
    }

    const shapesToSave = Array.from(pendingSaves.current.values());
    const idsToDelete = Array.from(pendingDeletes.current);

    if (shapesToSave.length === 0 && idsToDelete.length === 0) return;

    syncInFlight.current = true;
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }

    const saving = shapesToSave.map((s) => ({
      elementId: s.id,
      type: s.type,
      data: s,
    }));
    const deleting = [...idsToDelete];

    onSaveStatusChange?.("saving");

    try {
      if (isAuthenticated && drawingId && drawingId !== "local") {
        if (saving.length > 0) {
          await saveShapesConvex({
            drawingId: drawingId as Id<"drawings">,
            shapes: saving,
          });
        }
        if (deleting.length > 0) {
          await deleteShapesConvex({
            drawingId: drawingId as Id<"drawings">,
            elementIds: deleting,
          });
        }
      } else {
        // Local storage (idb-keyval)
        const localKey = `voiddraw_shapes_${drawingId || "local"}`;
        const currentLocalShapes = (await idb.get<Shape[]>(localKey)) || [];

        const updatedShapes = currentLocalShapes.filter(
          (s) => !deleting.includes(s.id),
        );
        saving.forEach((s) => {
          const idx = updatedShapes.findIndex((us) => us.id === s.elementId);
          if (idx >= 0) updatedShapes[idx] = s.data;
          else updatedShapes.push(s.data);
        });

        await idb.set(localKey, updatedShapes);
      }

      // Drop only what was actually sent: an edit made while the save was in
      // flight is a newer object under the same id and must stay pending.
      shapesToSave.forEach((sent) => {
        if (pendingSaves.current.get(sent.id) === sent)
          pendingSaves.current.delete(sent.id);
      });
      idsToDelete.forEach((id) => pendingDeletes.current.delete(id));

      retryAttempt.current = 0;
      onSaved?.(Date.now());

      if (pendingSaves.current.size > 0 || pendingDeletes.current.size > 0) {
        // More changes arrived mid-save; flush them shortly.
        syncTimeoutRef.current = setTimeout(() => {
          syncTimeoutRef.current = null;
          void syncRef.current();
        }, SYNC_DEBOUNCE_MS);
      } else {
        onSaveStatusChange?.("saved");
      }
    } catch (err) {
      // Keep the pending changes so nothing is lost, and retry with backoff.
      console.error("Failed to sync shapes:", err);
      onSaveStatusChange?.("error");
      syncAgain.current = false;
      const attempt = (retryAttempt.current += 1);
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = setTimeout(() => {
        retryTimeoutRef.current = null;
        void syncRef.current();
      }, retryDelay(attempt));
    } finally {
      syncInFlight.current = false;
      // A caller arrived mid-save; run once more, unless a retry is scheduled.
      if (
        syncAgain.current &&
        !retryTimeoutRef.current &&
        !syncTimeoutRef.current
      ) {
        syncAgain.current = false;
        syncTimeoutRef.current = setTimeout(() => {
          syncTimeoutRef.current = null;
          void syncRef.current();
        }, 0);
      }
    }
  }, [
    drawingId,
    isAuthenticated,
    saveShapesConvex,
    deleteShapesConvex,
    onSaveStatusChange,
    onSaved,
  ]);

  useEffect(() => {
    syncRef.current = syncToStorage;
  }, [syncToStorage]);

  const queueSync = useCallback(() => {
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    // A fresh edit pre-empts any scheduled retry and resets the backoff.
    if (retryTimeoutRef.current) {
      clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = null;
    }
    retryAttempt.current = 0;
    syncTimeoutRef.current = setTimeout(() => {
      syncTimeoutRef.current = null;
      void syncRef.current();
    }, SYNC_DEBOUNCE_MS);
  }, []);

  useEffect(() => {
    const handleBeforeUnload = () => {
      void syncToStorage();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
      void syncToStorage();
    };
  }, [syncToStorage]);

  // Initial load and sync
  const isFirstLoad = useRef(true);
  useEffect(() => {
    const loadShapes = async () => {
      if (isAuthenticated && drawingId && drawingId !== "local") {
        if (convexShapes) {
          // normalizeLoadedOrder fills in orders for drawings saved before
          // z-order existed, using the creation order the query returns.
          const transformed = normalizeLoadedOrder(
            convexShapes.map((s) => ({ ...s.data, id: s.elementId })),
          );

          if (
            isFirstLoad.current ||
            (pendingSaves.current.size === 0 &&
              pendingDeletes.current.size === 0)
          ) {
            if (isFirstLoad.current) {
              dispatch({
                type: "RESET",
                shapes: transformed,
                history: [transformed],
                historyIndex: 0,
              });
              isFirstLoad.current = false;
            } else {
              dispatch({ type: "SET_SHAPES", shapes: transformed });
            }
          }
        }
      } else {
        // Local load
        const localKey = `voiddraw_shapes_${drawingId || "local"}`;
        const localShapes = normalizeLoadedOrder(
          (await idb.get<Shape[]>(localKey)) || [],
        );
        if (isFirstLoad.current) {
          dispatch({
            type: "RESET",
            shapes: localShapes,
            history: [localShapes],
            historyIndex: 0,
          });
          isFirstLoad.current = false;
        } else {
          dispatch({ type: "SET_SHAPES", shapes: localShapes });
        }
      }
    };

    void loadShapes();
  }, [convexShapes, drawingId, isAuthenticated]);

  // Sticker artwork lives in lazily imported catalog chunks; load the ones a
  // saved drawing needs, then repaint when they arrive.
  useEffect(() => {
    const ids = shapes
      .filter((s): s is StickerShape => s.type === "sticker")
      .map((s) => s.stickerId);
    if (ids.length > 0) void ensureStickers(ids);
  }, [shapes]);

  // Reset first load on drawing change
  useEffect(() => {
    isFirstLoad.current = true;
    dispatch({ type: "RESET" });
    pendingSaves.current.clear();
    pendingDeletes.current.clear();
  }, [drawingId]);

  // Drawing state
  const isDrawing = useRef(false);
  const dragMode = useRef<DragMode>("none");
  const dragStart = useRef<Point>({ x: 0, y: 0 });
  const dragShapeStart = useRef<Shape | null>(null);
  const currentShape = useRef<Shape | null>(null);
  const resizeHandle = useRef<number>(-1);
  // One history entry per erase gesture, pushed at the first removal so a drag
  // that starts on empty canvas is still undoable.
  const erasePushed = useRef(false);

  // Viewport gestures
  const panScreen = useRef<Point | null>(null);
  const spacePressed = useRef(false);
  const pinchState = useRef<{
    distance: number;
    center: Point;
    viewport: Viewport;
  } | null>(null);

  // Object commands: duplicate and a single-slot clipboard.
  const clipboard = useRef<Shape[]>([]);

  const addShapes = useCallback(
    (newShapes: Shape[], selectId: string | null = null) => {
      if (newShapes.length === 0) return;
      // Stack new shapes on top, keeping the order they were given in.
      const base = nextOrder(shapes);
      const placed = newShapes.map((s, i) => ({ ...s, order: base + i }));
      placed.forEach((s) => pendingSaves.current.set(s.id, s));
      dispatch({ type: "ADD_SHAPES", shapes: placed, selectId });
      queueSync();
    },
    [shapes, dispatch, queueSync],
  );

  const copySelected = useCallback(() => {
    const shape = shapes.find((s) => s.id === selectedId);
    if (shape) clipboard.current = [cloneShape(shape, shape.id)];
  }, [shapes, selectedId]);

  const cutSelected = useCallback(() => {
    const shape = shapes.find((s) => s.id === selectedId);
    if (!shape) return;
    clipboard.current = [cloneShape(shape, shape.id)];
    pendingSaves.current.delete(shape.id);
    pendingDeletes.current.add(shape.id);
    dispatch({ type: "DELETE_SELECTED" });
    queueSync();
  }, [shapes, selectedId, dispatch, queueSync]);

  const pasteClipboard = useCallback(() => {
    if (clipboard.current.length === 0) return;
    // Offset each paste so repeated pastes cascade instead of stacking.
    const pasted = moveShapes(
      cloneShapes(clipboard.current, genId),
      CLONE_OFFSET,
      CLONE_OFFSET,
    );
    clipboard.current = pasted;
    addShapes(pasted, pasted[pasted.length - 1].id);
  }, [addShapes]);

  const duplicateSelected = useCallback(() => {
    const shape = shapes.find((s) => s.id === selectedId);
    if (!shape) return;
    const copy = moveShape(
      cloneShape(shape, genId()),
      CLONE_OFFSET,
      CLONE_OFFSET,
    );
    addShapes([copy], copy.id);
  }, [shapes, selectedId, addShapes]);

  const reorderSelected = useCallback(
    (mode: ReorderMode) => {
      if (!selectedId) return;
      const next = reorder(shapes, selectedId, mode);
      if (!next) return;
      // Only the shapes whose order actually changed need saving.
      const previous = new Map(shapes.map((s) => [s.id, s.order]));
      next.forEach((s) => {
        if (previous.get(s.id) !== s.order) pendingSaves.current.set(s.id, s);
      });
      dispatch({ type: "PUSH_HISTORY", shapes: next });
      queueSync();
    },
    [shapes, selectedId, dispatch, queueSync],
  );

  /**
   * Apply a history snapshot and sync only what changed. Restoring a shape in
   * `pendingDeletes` must cancel the delete, or the flush sends save+delete and
   * the shape disappears from the server while still on screen.
   */
  const restoreSnapshot = useCallback(
    (target: Shape[]) => {
      const { save, remove } = planRestore(shapes, target);
      save.forEach((s) => {
        pendingDeletes.current.delete(s.id);
        pendingSaves.current.set(s.id, s);
      });
      remove.forEach((id) => {
        pendingSaves.current.delete(id);
        pendingDeletes.current.add(id);
      });
      queueSync();
    },
    [shapes, queueSync],
  );

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    restoreSnapshot(history[historyIndex - 1]);
    dispatch({ type: "UNDO" });
  }, [history, historyIndex, restoreSnapshot, dispatch]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    restoreSnapshot(history[historyIndex + 1]);
    dispatch({ type: "REDO" });
  }, [history, historyIndex, restoreSnapshot, dispatch]);

  useImperativeHandle(ref, () => ({
    undo,
    redo,
    clear() {
      shapes.forEach((s) => {
        pendingSaves.current.delete(s.id);
        pendingDeletes.current.add(s.id);
      });
      dispatch({ type: "CLEAR" });
      void syncToStorage(); // Clear is immediate
    },
    deleteSelected() {
      if (selectedId) {
        pendingSaves.current.delete(selectedId);
        pendingDeletes.current.add(selectedId);
        dispatch({ type: "DELETE_SELECTED" });
        queueSync();
      }
    },
    duplicateSelected,
    copySelected,
    cutSelected,
    pasteClipboard,
    addSticker(def: StickerDef) {
      // Keep the art in memory for this session, then drop it on the canvas.
      registerSticker(def);
      const size = 128;
      const center = screenToWorld(
        { x: dimensions.width / 2, y: dimensions.height / 2 },
        viewport,
      );
      const sticker: StickerShape = {
        id: genId(),
        type: "sticker",
        stickerId: def.id,
        x: center.x - size / 2,
        y: center.y - size / 2,
        size,
        color: activeColor,
        strokeWidth: activeStrokeWidth,
        strokeStyle: activeStrokeStyle,
        rotation: 0,
      };
      addShapes([sticker], sticker.id);
    },
    reorder: reorderSelected,
    retrySave() {
      void syncToStorage();
    },
    async exportPDF(filename?: string) {
      // jsPDF is large; load it only when the user actually exports.
      const { jsPDF } = await import("jspdf");
      // Rotated shapes render outside their unrotated box; export the bounds as
      // drawn so corners are not cropped.
      const content = getContentBounds(shapes, getShapeRenderBounds);
      const margin = 40;
      const width = Math.max(
        1,
        Math.ceil(
          content ? content.width + margin * 2 : dimensions.width || 1080,
        ),
      );
      const height = Math.max(
        1,
        Math.ceil(
          content ? content.height + margin * 2 : dimensions.height || 1080,
        ),
      );
      const originX = content ? content.x - margin : 0;
      const originY = content ? content.y - margin : 0;
      // Render at 2x for a crisp print, scaled down so the canvas stays inside
      // browser limits for drawings spread over a large area.
      const exportScale = Math.min(2, MAX_EXPORT_PX / Math.max(width, height));

      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = Math.ceil(width * exportScale);
      tempCanvas.height = Math.ceil(height * exportScale);
      const tempCtx = tempCanvas.getContext("2d");
      if (!tempCtx) return;

      tempCtx.setTransform(
        exportScale,
        0,
        0,
        exportScale,
        -originX * exportScale,
        -originY * exportScale,
      );
      tempCtx.fillStyle = isDarkMode ? "#2d262e" : "#fdf4f6";
      tempCtx.fillRect(originX, originY, width, height);

      shapes.forEach((shape) => renderShape(tempCtx, shape));

      const imgData = tempCanvas.toDataURL("image/png");
      const pdf = new jsPDF({
        orientation: width > height ? "landscape" : "portrait",
        unit: "px",
        format: [width, height],
      });

      pdf.addImage(imgData, "PNG", 0, 0, width, height);

      const name = filename?.trim() || "voiddraw-export";
      const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, "-")
        .slice(0, 19);
      pdf.save(`${name}-${timestamp}.pdf`);
    },
  }));

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (editingTextId) return;
      // Never hijack keys while the user is typing in a field.
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      // Shift changes e.key casing ("Z" vs "z"), so compare lowercased.
      const key = e.key.toLowerCase();

      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if (mod && key === "y") {
        e.preventDefault();
        redo();
      }
      if (mod && key === "c") {
        e.preventDefault();
        copySelected();
      }
      if (mod && key === "x") {
        e.preventDefault();
        cutSelected();
      }
      if (mod && key === "v") {
        e.preventDefault();
        pasteClipboard();
      }
      if (mod && key === "d") {
        e.preventDefault();
        duplicateSelected();
      }
      if (mod && (key === "]" || key === "}")) {
        e.preventDefault();
        reorderSelected(e.shiftKey ? "front" : "forward");
      }
      if (mod && (key === "[" || key === "{")) {
        e.preventDefault();
        reorderSelected(e.shiftKey ? "back" : "backward");
      }
      if ((key === "delete" || key === "backspace") && selectedId) {
        e.preventDefault();
        pendingSaves.current.delete(selectedId);
        pendingDeletes.current.add(selectedId);
        dispatch({ type: "DELETE_SELECTED" });
        queueSync();
      }
      if (key === "escape") {
        dispatch({ type: "SELECT", id: null });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [
    selectedId,
    editingTextId,
    undo,
    redo,
    queueSync,
    dispatch,
    copySelected,
    cutSelected,
    pasteClipboard,
    duplicateSelected,
    reorderSelected,
  ]);

  useEffect(() => {
    function handleResize() {
      const container = containerRef.current;
      if (!container) return;
      const { width, height } = container.getBoundingClientRect();
      setDimensions({ width, height, dpr: window.devicePixelRatio || 1 });
    }
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Paint the current scene (grid + culled shapes + selection).
  const paint = useCallback(
    (overlay: Shape | null = null) => {
      const canvas = canvasEl.current;
      if (!canvas || dimensions.width === 0) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      drawScene(ctx, {
        dimensions,
        viewport,
        isDarkMode,
        preferences,
        shapes,
        selectedId,
        overlay,
      });
      // Only the fields read by drawScene are dependencies, so unrelated
      // preference changes don't force a repaint.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [
      dimensions,
      viewport,
      isDarkMode,
      preferences.showGrid,
      preferences.gridSize,
      preferences.backgroundPattern,
      shapes,
      selectedId,
      catalogVersion,
    ],
  );

  useEffect(() => {
    paint();
  }, [paint]);

  const zoomAtCenter = useCallback(
    (factor: number) => {
      setViewport((vp) =>
        zoomAt(
          vp,
          { x: dimensions.width / 2, y: dimensions.height / 2 },
          factor,
        ),
      );
    },
    [dimensions.width, dimensions.height],
  );

  const resetZoom = useCallback(() => {
    setViewport((vp) =>
      setScaleAt(vp, { x: dimensions.width / 2, y: dimensions.height / 2 }, 1),
    );
  }, [dimensions.width, dimensions.height]);

  const fitView = useCallback(() => {
    setViewport(fitToContent(getContentBounds(shapes), dimensions));
  }, [shapes, dimensions]);

  // Wheel: pan by default; ctrl/cmd (and trackpad pinch) zooms at the cursor.
  useEffect(() => {
    const canvas = canvasEl.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (e.ctrlKey || e.metaKey) {
        setViewport((vp) => zoomAt(vp, screen, Math.exp(-e.deltaY * 0.01)));
      } else {
        setViewport((vp) => panBy(vp, -e.deltaX, -e.deltaY));
      }
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  // Space-to-pan and zoom keyboard shortcuts.
  useEffect(() => {
    const isTyping = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        tag === "BUTTON" ||
        el.isContentEditable
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTyping()) {
        spacePressed.current = true;
        setSpaceDown(true);
        e.preventDefault();
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === "0") {
        e.preventDefault();
        setViewport(DEFAULT_VIEWPORT);
      } else if (e.key === "1") {
        e.preventDefault();
        fitView();
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        zoomAtCenter(1.2);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        zoomAtCenter(1 / 1.2);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spacePressed.current = false;
        setSpaceDown(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [fitView, zoomAtCenter]);

  function snap(val: number): number {
    if (!preferences.snapToGrid) return val;
    return Math.round(val / preferences.gridSize) * preferences.gridSize;
  }

  function snapPoint(pt: Point): Point {
    return { x: snap(pt.x), y: snap(pt.y) };
  }

  function getScreenPoint(e: MouseEvent | TouchEvent): Point {
    const canvas = canvasEl.current!;
    const rect = canvas.getBoundingClientRect();
    if ("touches" in e) {
      const touch = e.touches[0] || e.changedTouches[0];
      return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
    }
    return {
      x: (e as MouseEvent).clientX - rect.left,
      y: (e as MouseEvent).clientY - rect.top,
    };
  }

  function getEventPoint(e: MouseEvent | TouchEvent): Point {
    return screenToWorld(getScreenPoint(e), viewport);
  }

  function getTouchPinch(
    e: TouchEvent,
  ): { distance: number; center: Point } | null {
    if (e.touches.length < 2) return null;
    const canvas = canvasEl.current!;
    const rect = canvas.getBoundingClientRect();
    const a = e.touches[0];
    const b = e.touches[1];
    const ax = a.clientX - rect.left;
    const ay = a.clientY - rect.top;
    const bx = b.clientX - rect.left;
    const by = b.clientY - rect.top;
    return {
      distance: Math.hypot(ax - bx, ay - by),
      center: { x: (ax + bx) / 2, y: (ay + by) / 2 },
    };
  }

  function hitTestHandle(shape: Shape, pt: Point): number {
    const bounds = getShapeBounds(shape);
    if (!bounds) return -1;
    const { x, y, width, height } = bounds;
    const cx = x + width / 2;
    const cy = y + height / 2;
    const rad = (shape.rotation * Math.PI) / 180;
    // Handles are drawn at a constant screen size, so hit-test with the same
    // world-space size they occupy at the current zoom.
    const pad = SELECTION_PAD / viewport.scale;
    const handle = HANDLE_SIZE / viewport.scale;
    const rotateOffset = ROTATE_OFFSET / viewport.scale;

    function rotatePoint(p: Point): Point {
      const dx = p.x - cx;
      const dy = p.y - cy;
      return {
        x: cx + dx * Math.cos(-rad) - dy * Math.sin(-rad),
        y: cy + dx * Math.sin(-rad) + dy * Math.cos(-rad),
      };
    }

    const rpt = rotatePoint(pt);

    const rotateHandlePos = rotatePoint({ x: cx, y: y - pad - rotateOffset });
    const rdx = rpt.x - rotateHandlePos.x;
    const rdy = rpt.y - rotateHandlePos.y;
    if (Math.sqrt(rdx * rdx + rdy * rdy) < handle) return 8;

    const handles = getHandlePositions(
      x - pad,
      y - pad,
      width + pad * 2,
      height + pad * 2,
    );
    for (let i = 0; i < handles.length; i++) {
      const h = handles[i];
      if (Math.abs(rpt.x - h.x) < handle && Math.abs(rpt.y - h.y) < handle) {
        return i;
      }
    }
    return -1;
  }

  /** Delete every shape under the eraser point. Removes once per gesture. */
  function eraseAt(pt: Point) {
    const removed: Shape[] = [];
    const kept: Shape[] = [];
    for (const s of shapes) (hitTestShape(s, pt) ? removed : kept).push(s);
    if (removed.length === 0) return;
    removed.forEach((s) => {
      pendingSaves.current.delete(s.id);
      pendingDeletes.current.add(s.id);
    });
    if (!erasePushed.current) {
      erasePushed.current = true;
      dispatch({ type: "PUSH_HISTORY", shapes: kept });
    } else {
      dispatch({ type: "SET_SHAPES", shapes: kept });
    }
    queueSync();
  }

  function onPointerDown(e: MouseEvent | TouchEvent) {
    if (editingTextId) {
      commitText();
      return;
    }

    // Two-finger touch: pinch-zoom and pan the viewport.
    if ("touches" in e && (e as TouchEvent).touches.length >= 2) {
      const pinch = getTouchPinch(e as TouchEvent);
      if (pinch) {
        pinchState.current = { ...pinch, viewport };
        currentShape.current = null;
        dragMode.current = "none";
        isDrawing.current = false;
        return;
      }
    }

    // Middle mouse, or space held: pan the viewport.
    const isPanGesture =
      (!("touches" in e) && (e as MouseEvent).button === 1) ||
      spacePressed.current;
    if (isPanGesture) {
      e.preventDefault();
      panScreen.current = getScreenPoint(e);
      dragMode.current = "pan";
      isDrawing.current = true;
      return;
    }

    let pt = getEventPoint(e);

    if (activeTool === "select") {
      if (selectedId) {
        const shape = shapes.find((s) => s.id === selectedId);
        if (shape) {
          const handle = hitTestHandle(shape, pt);
          if (handle === 8) {
            dragMode.current = "rotate";
            dragStart.current = pt;
            dragShapeStart.current = { ...shape };
            isDrawing.current = true;
            return;
          }
          if (handle >= 0) {
            dragMode.current = "resize";
            resizeHandle.current = handle;
            dragStart.current = pt;
            dragShapeStart.current = JSON.parse(JSON.stringify(shape));
            isDrawing.current = true;
            return;
          }
        }
      }

      let hit: Shape | null = null;
      for (let i = shapes.length - 1; i >= 0; i--) {
        if (hitTestShape(shapes[i], pt)) {
          hit = shapes[i];
          break;
        }
      }

      if (hit) {
        dispatch({ type: "SELECT", id: hit.id });
        dragMode.current = "move";
        dragStart.current = pt;
        dragShapeStart.current = JSON.parse(JSON.stringify(hit));
        isDrawing.current = true;
      } else {
        dispatch({ type: "SELECT", id: null });
      }
      return;
    }

    if (activeTool === "eraser") {
      erasePushed.current = false;
      eraseAt(pt);
      isDrawing.current = true;
      dragMode.current = "draw";
      return;
    }

    if (activeTool === "text") {
      const snappedPt = snapPoint(pt);
      setTextPos(snappedPt);
      setTextInput("");
      setEditingTextId("new");
      setTimeout(() => textInputRef.current?.focus(), 50);
      return;
    }

    isDrawing.current = true;
    dragMode.current = "draw";
    pt = snapPoint(pt);
    dragStart.current = pt;

    const base = {
      id: genId(),
      color: activeColor,
      strokeWidth: activeStrokeWidth,
      strokeStyle: activeStrokeStyle,
      rotation: 0,
      order: nextOrder(shapes),
    };

    if (activeTool === "pen") {
      currentShape.current = { ...base, type: "pen", points: [pt] } as PenShape;
    } else if (activeTool === "rect") {
      currentShape.current = {
        ...base,
        type: "rect",
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
      } as RectShape;
    } else if (activeTool === "ellipse") {
      currentShape.current = {
        ...base,
        type: "ellipse",
        cx: pt.x,
        cy: pt.y,
        rx: 0,
        ry: 0,
      } as EllipseShape;
    } else if (activeTool === "line") {
      currentShape.current = {
        ...base,
        type: "line",
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      } as LineShape;
    }
  }

  function onPointerMove(e: MouseEvent | TouchEvent) {
    // Pinch-zoom / two-finger pan.
    if ("touches" in e && pinchState.current) {
      const pinch = getTouchPinch(e as TouchEvent);
      if (!pinch) return;
      const start = pinchState.current;
      const factor = start.distance > 0 ? pinch.distance / start.distance : 1;
      const zoomed = setScaleAt(
        start.viewport,
        start.center,
        start.viewport.scale * factor,
      );
      setViewport(
        panBy(
          zoomed,
          pinch.center.x - start.center.x,
          pinch.center.y - start.center.y,
        ),
      );
      return;
    }

    // Desktop pan (middle mouse / space).
    if (dragMode.current === "pan" && panScreen.current) {
      const screen = getScreenPoint(e);
      const from = panScreen.current;
      panScreen.current = screen;
      setViewport((vp) => panBy(vp, screen.x - from.x, screen.y - from.y));
      return;
    }

    if (!isDrawing.current) return;
    let pt = getEventPoint(e);

    if (activeTool === "eraser" && dragMode.current === "draw") {
      eraseAt(pt);
      return;
    }

    if (activeTool === "select") {
      const shape = shapes.find((s) => s.id === selectedId);
      if (!shape || !dragShapeStart.current) return;

      if (dragMode.current === "move") {
        // Snap the resulting position, not the delta, so shapes land on the grid.
        const start = dragShapeStart.current;
        const anchor = shapeAnchor(start);
        const dx = snap(anchor.x + (pt.x - dragStart.current.x)) - anchor.x;
        const dy = snap(anchor.y + (pt.y - dragStart.current.y)) - anchor.y;
        const moved = moveShape(start, dx, dy);
        dispatch({
          type: "SET_SHAPES",
          shapes: shapes.map((s) => (s.id === selectedId ? moved : s)),
        });
      } else if (dragMode.current === "rotate") {
        const bounds = getShapeBounds(shape);
        if (!bounds) return;
        const cx = bounds.x + bounds.width / 2;
        const cy = bounds.y + bounds.height / 2;
        let angle = Math.atan2(pt.y - cy, pt.x - cx) * (180 / Math.PI) + 90;
        dispatch({
          type: "SET_SHAPES",
          shapes: shapes.map((s) =>
            s.id === selectedId ? { ...s, rotation: angle } : s,
          ),
        });
      } else if (dragMode.current === "resize") {
        const resized = resizeShape(
          dragShapeStart.current,
          resizeHandle.current,
          dragStart.current,
          pt,
        );
        if (resized)
          dispatch({
            type: "SET_SHAPES",
            shapes: shapes.map((s) => (s.id === selectedId ? resized : s)),
          });
      }
      return;
    }

    if (!currentShape.current) return;
    pt = snapPoint(pt);

    if (activeTool === "pen") {
      const pen = currentShape.current as PenShape;
      const lastPt = pen.points[pen.points.length - 1];
      if (
        pen.points.length < MAX_STROKE_POINTS &&
        (lastPt.x !== pt.x || lastPt.y !== pt.y)
      ) {
        currentShape.current = { ...pen, points: [...pen.points, pt] };
      }
    } else if (activeTool === "rect") {
      const start = dragStart.current;
      const x = Math.min(start.x, pt.x);
      const y = Math.min(start.y, pt.y);
      const width = Math.abs(pt.x - start.x);
      const height = Math.abs(pt.y - start.y);
      currentShape.current = {
        ...currentShape.current,
        x,
        y,
        width,
        height,
      } as RectShape;
    } else if (activeTool === "ellipse") {
      const start = dragStart.current;
      const rx = Math.abs(pt.x - start.x) / 2;
      const ry = Math.abs(pt.y - start.y) / 2;
      const cx = (start.x + pt.x) / 2;
      const cy = (start.y + pt.y) / 2;
      currentShape.current = {
        ...currentShape.current,
        cx,
        cy,
        rx,
        ry,
      } as EllipseShape;
    } else if (activeTool === "line") {
      currentShape.current = {
        ...currentShape.current,
        x2: pt.x,
        y2: pt.y,
      } as LineShape;
    }

    paint(currentShape.current);
  }

  function onPointerUp(e: MouseEvent | TouchEvent) {
    if ("touches" in e && (e as TouchEvent).touches.length < 2) {
      pinchState.current = null;
    }

    if (!isDrawing.current) return;
    isDrawing.current = false;

    if (dragMode.current === "pan") {
      panScreen.current = null;
      dragMode.current = "none";
      return;
    }

    if (activeTool === "eraser") {
      dragMode.current = "none";
      return;
    }

    if (activeTool === "select") {
      if (
        dragMode.current === "move" ||
        dragMode.current === "resize" ||
        dragMode.current === "rotate"
      ) {
        const shape = shapes.find((s) => s.id === selectedId);
        if (shape) {
          pendingSaves.current.set(shape.id, shape);
          queueSync();
        }
        dispatch({ type: "PUSH_HISTORY", shapes: [...shapes] });
      }
      dragMode.current = "none";
      return;
    }

    if (currentShape.current) {
      let valid = true;
      const s = currentShape.current;
      if (s.type === "rect" && (s.width < 3 || s.height < 3)) valid = false;
      if (s.type === "ellipse" && (s.rx < 2 || s.ry < 2)) valid = false;
      if (s.type === "line") {
        const dx = s.x2 - s.x1;
        const dy = s.y2 - s.y1;
        if (Math.sqrt(dx * dx + dy * dy) < 3) valid = false;
      }
      if (s.type === "pen" && s.points.length < 2) valid = false;

      if (valid) {
        pendingSaves.current.set(s.id, s);
        const newShapes = [...shapes, currentShape.current];
        dispatch({ type: "PUSH_HISTORY", shapes: newShapes });
        queueSync();
      }
      currentShape.current = null;
    }
    dragMode.current = "none";
  }

  function commitText() {
    if (textInput.trim()) {
      const newShape: TextShape = {
        id: genId(),
        type: "text",
        color: activeColor,
        strokeWidth: activeStrokeWidth,
        strokeStyle: activeStrokeStyle,
        rotation: 0,
        x: textPos.x,
        y: textPos.y,
        text: textInput,
        fontSize: 18 + activeStrokeWidth * 1.5,
        fontFamily: preferences.defaultFont,
        order: nextOrder(shapes),
      };
      pendingSaves.current.set(newShape.id, newShape);
      const newShapes = [...shapes, newShape];
      dispatch({ type: "PUSH_HISTORY", shapes: newShapes });
      queueSync();
    }
    setEditingTextId(null);
    setTextInput("");
  }

  function resizeShape(
    shape: Shape,
    handle: number,
    start: Point,
    current: Point,
  ): Shape | null {
    // Drag delta in the shape's own (unrotated) frame: rect/ellipse/line
    // coordinates are stored before rotation, so handles must resize along
    // their local axes, not the screen axes.
    const rad = (-shape.rotation * Math.PI) / 180;
    const dx = current.x - start.x;
    const dy = current.y - start.y;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);

    const left = handle === 0 || handle === 6 || handle === 7;
    const right = handle === 2 || handle === 3 || handle === 4;
    const top = handle === 0 || handle === 1 || handle === 2;
    const bottom = handle === 4 || handle === 5 || handle === 6;

    if (shape.type === "rect") {
      let { x, y, width, height } = shape;
      if (left) {
        x += lx;
        width -= lx;
      } else if (right) {
        width += lx;
      }
      if (top) {
        y += ly;
        height -= ly;
      } else if (bottom) {
        height += ly;
      }
      return {
        ...shape,
        x,
        y,
        width: Math.max(10, width),
        height: Math.max(10, height),
      };
    }
    if (shape.type === "sticker") {
      // Stickers stay square: the dominant drag direction decides the size.
      let { x, y, size } = shape;
      let delta = 0;
      if (right) delta = lx;
      else if (left) delta = -lx;
      else if (bottom) delta = ly;
      else if (top) delta = -ly;
      const next = Math.max(16, size + delta);
      if (left) x -= next - size;
      if (top) y -= next - size;
      return { ...shape, x, y, size: next };
    }
    if (shape.type === "ellipse") {
      // Keep the opposite edge fixed: move the centre by half the drag and
      // change the radius by the other half.
      let { cx, cy, rx, ry } = shape;
      if (left) {
        cx += lx / 2;
        rx -= lx / 2;
      } else if (right) {
        cx += lx / 2;
        rx += lx / 2;
      }
      if (top) {
        cy += ly / 2;
        ry -= ly / 2;
      } else if (bottom) {
        cy += ly / 2;
        ry += ly / 2;
      }
      return {
        ...shape,
        cx,
        cy,
        rx: Math.max(5, rx),
        ry: Math.max(5, ry),
      };
    }
    if (shape.type === "line") {
      if (handle <= 2 || handle >= 6) {
        return { ...shape, x1: shape.x1 + lx, y1: shape.y1 + ly };
      }
      return { ...shape, x2: shape.x2 + lx, y2: shape.y2 + ly };
    }
    return shape;
  }

  const cursor = spaceDown
    ? "grab"
    : activeTool === "pen"
      ? "crosshair"
      : activeTool === "eraser"
        ? "cell"
        : activeTool === "text"
          ? "text"
          : activeTool === "select"
            ? "default"
            : "crosshair";

  const textScreen = worldToScreen(textPos, viewport);

  return (
    <div ref={containerRef} className="w-full h-full relative">
      <canvas
        ref={canvasEl}
        width={Math.round(dimensions.width * dimensions.dpr)}
        height={Math.round(dimensions.height * dimensions.dpr)}
        style={{ cursor, touchAction: "none" }}
        className="absolute inset-0 w-full h-full"
        onMouseDown={onPointerDown}
        onMouseMove={onPointerMove}
        onMouseUp={onPointerUp}
        onMouseLeave={onPointerUp}
        onTouchStart={onPointerDown}
        onTouchMove={onPointerMove}
        onTouchEnd={onPointerUp}
      />
      {editingTextId && (
        <input
          ref={textInputRef}
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitText();
            if (e.key === "Escape") {
              setEditingTextId(null);
              setTextInput("");
            }
          }}
          onBlur={commitText}
          className="canvas-text-input"
          style={{
            left: textScreen.x,
            top: textScreen.y - 10 * viewport.scale,
            fontSize: (18 + activeStrokeWidth * 1.5) * viewport.scale,
            color: activeColor,
            fontFamily: "Inter var, sans-serif",
          }}
          placeholder="Type here…"
        />
      )}

      <div className="absolute bottom-4 right-4 z-10 flex items-center gap-0.5 rounded-xl border border-border-subtle bg-surface/80 px-1 py-1 shadow-lg backdrop-blur">
        <button
          type="button"
          title="Zoom out (Ctrl -)"
          onClick={() => zoomAtCenter(1 / 1.2)}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-canvas hover:text-text-main"
        >
          <Minus size={14} weight="bold" />
        </button>
        <button
          type="button"
          title="Reset to 100% (Ctrl 0)"
          onClick={resetZoom}
          className="h-7 min-w-12 rounded-lg px-1 text-xs font-bold text-text-muted transition-colors hover:bg-canvas hover:text-text-main"
        >
          {Math.round(viewport.scale * 100)}%
        </button>
        <button
          type="button"
          title="Zoom in (Ctrl +)"
          onClick={() => zoomAtCenter(1.2)}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-canvas hover:text-text-main"
        >
          <Plus size={14} weight="bold" />
        </button>
        <div className="mx-0.5 h-4 w-px bg-border-subtle" />
        <button
          type="button"
          title="Fit to content (Ctrl 1)"
          onClick={fitView}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-canvas hover:text-text-main"
        >
          <CornersOut size={14} weight="bold" />
        </button>
      </div>
    </div>
  );
}
