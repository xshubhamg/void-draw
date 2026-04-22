import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  useEffect,
  useCallback,
  MouseEvent,
  TouchEvent,
} from "react";
import { Tool, Shape, Point, PenShape, RectShape, EllipseShape, LineShape, TextShape, UserPreferences, StrokeStyle } from "./types";
import { renderShape, getShapeBounds, hitTestShape } from "./shapeUtils";
import { jsPDF } from "jspdf";
import { useQuery, useMutation, useConvexAuth } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import * as idb from "idb-keyval";

export interface CanvasRef {
  undo: () => void;
  redo: () => void;
  clear: () => void;
  deleteSelected: () => void;
  exportPDF: (filename?: string) => void;
}

interface CanvasProps {
  drawingId: string | null;
  activeTool: Tool;
  activeColor: string;
  activeStrokeWidth: number;
  activeStrokeStyle: StrokeStyle;
  onHistoryChange: (canUndo: boolean, canRedo: boolean) => void;
  isDarkMode: boolean;
  preferences: UserPreferences;
}

type DragMode = "none" | "move" | "resize" | "rotate" | "draw";

const HANDLE_SIZE = 8;
const ROTATE_OFFSET = 24;

function genId() {
  return Math.random().toString(36).slice(2, 10);
}

export const Canvas = forwardRef<CanvasRef, CanvasProps>(
  ({ drawingId, activeTool, activeColor, activeStrokeWidth, activeStrokeStyle, onHistoryChange, isDarkMode, preferences }, ref) => {
    const canvasEl = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const { isAuthenticated } = useConvexAuth();
    
    // Convex data
    const convexShapes = useQuery(
      api.shapes.getShapes, 
      isAuthenticated && drawingId && drawingId !== "local" ? { drawingId: drawingId as Id<"drawings"> } : "skip"
    );
    const saveShapesConvex = useMutation(api.shapes.saveShapes);
    const deleteShapesConvex = useMutation(api.shapes.deleteShapes);

    // Local state for immediate feedback and history
    const [shapes, setShapes] = useState<Shape[]>([]);
    const [history, setHistory] = useState<Shape[][]>([[]]);
    const [historyIndex, setHistoryIndex] = useState(0);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [editingTextId, setEditingTextId] = useState<string | null>(null);
    const [textInput, setTextInput] = useState("");
    const [textPos, setTextPos] = useState<Point>({ x: 0, y: 0 });
    const textInputRef = useRef<HTMLInputElement>(null);

    // Syncing logic refs
    const pendingSaves = useRef<Map<string, Shape>>(new Map());
    const pendingDeletes = useRef<Set<string>>(new Set());
    const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    const syncToStorage = useCallback(async () => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }

      const shapesToSave = Array.from(pendingSaves.current.values());
      const idsToDelete = Array.from(pendingDeletes.current);

      if (shapesToSave.length === 0 && idsToDelete.length === 0) return;

      const saving = shapesToSave.map(s => ({ elementId: s.id, type: s.type, data: s }));
      const deleting = [...idsToDelete];
      
      pendingSaves.current.clear();
      pendingDeletes.current.clear();

      try {
        if (isAuthenticated && drawingId && drawingId !== "local") {
          if (saving.length > 0) {
            await saveShapesConvex({ drawingId: drawingId as Id<"drawings">, shapes: saving });
          }
          if (deleting.length > 0) {
            await deleteShapesConvex({ drawingId: drawingId as Id<"drawings">, elementIds: deleting });
          }
        } else {
          // Local storage (idb-keyval)
          const localKey = `voiddraw_shapes_${drawingId || "local"}`;
          const currentLocalShapes = (await idb.get<Shape[]>(localKey)) || [];
          
          let updatedShapes = currentLocalShapes.filter(s => !deleting.includes(s.id));
          saving.forEach(s => {
            const idx = updatedShapes.findIndex(us => us.id === s.elementId);
            if (idx >= 0) updatedShapes[idx] = s.data;
            else updatedShapes.push(s.data);
          });
          
          await idb.set(localKey, updatedShapes);
        }
      } catch (err) {
        console.error("Failed to sync shapes:", err);
      }
    }, [drawingId, isAuthenticated, saveShapesConvex, deleteShapesConvex]);

    const queueSync = useCallback(() => {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = setTimeout(syncToStorage, 1000); 
    }, [syncToStorage]);

    useEffect(() => {
      const handleBeforeUnload = () => {
        void syncToStorage();
      };
      window.addEventListener("beforeunload", handleBeforeUnload);
      return () => {
        window.removeEventListener("beforeunload", handleBeforeUnload);
        void syncToStorage();
      };
    }, [syncToStorage]);

    // Initial load and sync
    const isFirstLoad = useRef(true);
    useEffect(() => {
      const loadShapes = async () => {
        if (isAuthenticated && drawingId && drawingId !== "local") {
          if (convexShapes) {
            const transformed: Shape[] = convexShapes.map((s) => ({
              ...s.data,
              id: s.elementId,
            }));
            
            if (isFirstLoad.current || (pendingSaves.current.size === 0 && pendingDeletes.current.size === 0)) {
              setShapes(transformed);
              if (isFirstLoad.current) {
                setHistory([transformed]);
                isFirstLoad.current = false;
              }
            }
          }
        } else {
          // Local load
          const localKey = `voiddraw_shapes_${drawingId || "local"}`;
          const localShapes = (await idb.get<Shape[]>(localKey)) || [];
          setShapes(localShapes);
          if (isFirstLoad.current) {
            setHistory([localShapes]);
            isFirstLoad.current = false;
          }
        }
      };
      
      void loadShapes();
    }, [convexShapes, drawingId, isAuthenticated]);

    // Reset first load on drawing change
    useEffect(() => {
      isFirstLoad.current = true;
      setHistoryIndex(0);
      setHistory([[]]);
      setShapes([]);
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

    const pushHistory = useCallback((newShapes: Shape[]) => {
      setHistory((prev) => {
        const next = prev.slice(0, historyIndex + 1);
        next.push(newShapes);
        return next;
      });
      setHistoryIndex((i) => i + 1);
    }, [historyIndex]);

    useEffect(() => {
      onHistoryChange(historyIndex > 0, historyIndex < history.length - 1);
    }, [historyIndex, history.length, onHistoryChange]);

    useImperativeHandle(ref, () => ({
      undo() {
        if (historyIndex > 0) {
          const newIndex = historyIndex - 1;
          const undoShapes = history[newIndex];
          setHistoryIndex(newIndex);
          setShapes(undoShapes);
          setSelectedId(null);
          
          undoShapes.forEach(s => pendingSaves.current.set(s.id, s));
          const currentIds = new Set(shapes.map(s => s.id));
          const undoIds = new Set(undoShapes.map(s => s.id));
          currentIds.forEach(id => {
            if (!undoIds.has(id)) pendingDeletes.current.add(id);
          });
          queueSync();
        }
      },
      redo() {
        if (historyIndex < history.length - 1) {
          const newIndex = historyIndex + 1;
          const redoShapes = history[newIndex];
          setHistoryIndex(newIndex);
          setShapes(redoShapes);
          setSelectedId(null);
          
          redoShapes.forEach(s => pendingSaves.current.set(s.id, s));
          queueSync();
        }
      },
      clear() {
        shapes.forEach(s => pendingDeletes.current.add(s.id));
        setShapes([]);
        pushHistory([]);
        setSelectedId(null);
        void syncToStorage(); // Clear is immediate
      },
      deleteSelected() {
        if (selectedId) {
          pendingDeletes.current.add(selectedId);
          const newShapes = shapes.filter((s) => s.id !== selectedId);
          setShapes(newShapes);
          pushHistory(newShapes);
          setSelectedId(null);
          queueSync();
        }
      },
      exportPDF(filename?: string) {
        const canvas = canvasEl.current;
        if (!canvas) return;

        const tempCanvas = document.createElement("canvas");
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tempCtx = tempCanvas.getContext("2d");
        if (!tempCtx) return;

        tempCtx.fillStyle = isDarkMode ? "#2d262e" : "#fdf4f6";
        tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

        shapes.forEach(shape => renderShape(tempCtx, shape));

        const imgData = tempCanvas.toDataURL("image/png");
        const pdf = new jsPDF({
          orientation: canvas.width > canvas.height ? "landscape" : "portrait",
          unit: "px",
          format: [canvas.width, canvas.height]
        });

        pdf.addImage(imgData, "PNG", 0, 0, canvas.width, canvas.height);
        
        const name = filename?.trim() || "voiddraw-export";
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        pdf.save(`${name}-${timestamp}.pdf`);
      }
    }));

    // Keyboard shortcuts
    useEffect(() => {
      const handler = (e: KeyboardEvent) => {
        if (editingTextId) return;
        if ((e.ctrlKey || e.metaKey) && e.key === "z") {
          e.preventDefault();
          if (historyIndex > 0) {
            const newIndex = historyIndex - 1;
            const undoShapes = history[newIndex];
            setHistoryIndex(newIndex);
            setShapes(undoShapes);
            setSelectedId(null);
            
            undoShapes.forEach(s => pendingSaves.current.set(s.id, s));
            const currentIds = new Set(shapes.map(s => s.id));
            const undoIds = new Set(undoShapes.map(s => s.id));
            currentIds.forEach(id => {
              if (!undoIds.has(id)) pendingDeletes.current.add(id);
            });
            queueSync();
          }
        }
        if ((e.ctrlKey || e.metaKey) && (e.key === "y" || (e.shiftKey && e.key === "z"))) {
          e.preventDefault();
          if (historyIndex < history.length - 1) {
            const newIndex = historyIndex + 1;
            const redoShapes = history[newIndex];
            setHistoryIndex(newIndex);
            setShapes(redoShapes);
            setSelectedId(null);
            
            redoShapes.forEach(s => pendingSaves.current.set(s.id, s));
            queueSync();
          }
        }
        if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
          pendingDeletes.current.add(selectedId);
          const newShapes = shapes.filter((s) => s.id !== selectedId);
          setShapes(newShapes);
          pushHistory(newShapes);
          setSelectedId(null);
          queueSync();
        }
        if (e.key === "Escape") {
          setSelectedId(null);
        }
      };
      window.addEventListener("keydown", handler);
      return () => window.removeEventListener("keydown", handler);
    }, [historyIndex, history, selectedId, shapes, pushHistory, editingTextId, drawingId, queueSync]);

    // Render
    useEffect(() => {
      const canvas = canvasEl.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (preferences.showGrid) {
        ctx.strokeStyle = isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";
        ctx.fillStyle = isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";
        const size = preferences.gridSize;
        
        if (preferences.backgroundPattern === "dots") {
          for (let x = size; x < canvas.width; x += size) {
            for (let y = size; y < canvas.height; y += size) {
              ctx.beginPath();
              ctx.arc(x, y, 1, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else if (preferences.backgroundPattern === "lines") {
          ctx.lineWidth = 0.5;
          for (let x = size; x < canvas.width; x += size) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
            ctx.stroke();
          }
          for (let y = size; y < canvas.height; y += size) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
          }
        }
      }

      shapes.forEach((shape) => renderShape(ctx, shape));

      if (selectedId) {
        const shape = shapes.find((s) => s.id === selectedId);
        if (shape) {
          drawSelection(ctx, shape, isDarkMode);
        }
      }
    }, [shapes, selectedId, isDarkMode, preferences.showGrid, preferences.gridSize, preferences.backgroundPattern]);

    function snap(val: number): number {
      if (!preferences.snapToGrid) return val;
      return Math.round(val / preferences.gridSize) * preferences.gridSize;
    }

    function snapPoint(pt: Point): Point {
      return { x: snap(pt.x), y: snap(pt.y) };
    }

    function drawSelection(ctx: CanvasRenderingContext2D, shape: Shape, isDark: boolean) {
      const bounds = getShapeBounds(shape);
      if (!bounds) return;
      const { x, y, width, height } = bounds;
      const cx = x + width / 2;
      const cy = y + height / 2;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((shape.rotation * Math.PI) / 180);
      ctx.translate(-cx, -cy);

      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(x - 4, y - 4, width + 8, height + 8);
      ctx.setLineDash([]);

      const handles = getHandlePositions(x - 4, y - 4, width + 8, height + 8);
      handles.forEach((h) => {
        ctx.fillStyle = isDark ? "#382d39" : "white";
        ctx.strokeStyle = "#fca5a5";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.rect(h.x - HANDLE_SIZE / 2, h.y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
        ctx.fill();
        ctx.stroke();
      });

      const rotateY = y - 4 - ROTATE_OFFSET;
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, y - 4);
      ctx.lineTo(cx, rotateY);
      ctx.stroke();

      ctx.fillStyle = "white";
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, rotateY, HANDLE_SIZE / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    function getHandlePositions(x: number, y: number, w: number, h: number): Point[] {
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

    function getEventPoint(e: MouseEvent | TouchEvent): Point {
      const canvas = canvasEl.current!;
      const rect = canvas.getBoundingClientRect();
      if ("touches" in e) {
        const touch = e.touches[0] || e.changedTouches[0];
        return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
      }
      return { x: (e as MouseEvent).clientX - rect.left, y: (e as MouseEvent).clientY - rect.top };
    }

    function hitTestHandle(shape: Shape, pt: Point): number {
      const bounds = getShapeBounds(shape);
      if (!bounds) return -1;
      const { x, y, width, height } = bounds;
      const cx = x + width / 2;
      const cy = y + height / 2;
      const rad = (shape.rotation * Math.PI) / 180;

      function rotatePoint(p: Point): Point {
        const dx = p.x - cx;
        const dy = p.y - cy;
        return {
          x: cx + dx * Math.cos(-rad) - dy * Math.sin(-rad),
          y: cy + dx * Math.sin(-rad) + dy * Math.cos(-rad),
        };
      }

      const rpt = rotatePoint(pt);

      const rotateHandlePos = rotatePoint({ x: cx, y: y - 4 - ROTATE_OFFSET });
      const rdx = rpt.x - rotateHandlePos.x;
      const rdy = rpt.y - rotateHandlePos.y;
      if (Math.sqrt(rdx * rdx + rdy * rdy) < HANDLE_SIZE) return 8;

      const handles = getHandlePositions(x - 4, y - 4, width + 8, height + 8);
      for (let i = 0; i < handles.length; i++) {
        const h = handles[i];
        if (Math.abs(rpt.x - h.x) < HANDLE_SIZE && Math.abs(rpt.y - h.y) < HANDLE_SIZE) {
          return i;
        }
      }
      return -1;
    }

    function onPointerDown(e: MouseEvent | TouchEvent) {
      if (editingTextId) {
        commitText();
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
          setSelectedId(hit.id);
          dragMode.current = "move";
          dragStart.current = pt;
          dragShapeStart.current = JSON.parse(JSON.stringify(hit));
          isDrawing.current = true;
        } else {
          setSelectedId(null);
        }
        return;
      }

      if (activeTool === "eraser") {
        const toRemove = shapes.filter((s) => hitTestShape(s, pt));
        if (toRemove.length > 0) {
          toRemove.forEach(s => pendingDeletes.current.add(s.id));
          const newShapes = shapes.filter((s) => !hitTestShape(s, pt));
          setShapes(newShapes);
          pushHistory(newShapes);
          queueSync();
        }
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
      };

      if (activeTool === "pen") {
        currentShape.current = { ...base, type: "pen", points: [pt] } as PenShape;
      } else if (activeTool === "rect") {
        currentShape.current = { ...base, type: "rect", x: pt.x, y: pt.y, width: 0, height: 0 } as RectShape;
      } else if (activeTool === "ellipse") {
        currentShape.current = { ...base, type: "ellipse", cx: pt.x, cy: pt.y, rx: 0, ry: 0 } as EllipseShape;
      } else if (activeTool === "line") {
        currentShape.current = { ...base, type: "line", x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y } as LineShape;
      }
    }

    function onPointerMove(e: MouseEvent | TouchEvent) {
      if (!isDrawing.current) return;
      let pt = getEventPoint(e);

      if (activeTool === "eraser" && dragMode.current === "draw") {
        const toRemove = shapes.filter((s) => hitTestShape(s, pt));
        if (toRemove.length > 0) {
          toRemove.forEach(s => pendingDeletes.current.add(s.id));
          const newShapes = shapes.filter((s) => !hitTestShape(s, pt));
          setShapes(newShapes);
          queueSync();
        }
        return;
      }

      if (activeTool === "select") {
        const shape = shapes.find((s) => s.id === selectedId);
        if (!shape || !dragShapeStart.current) return;

        if (dragMode.current === "move") {
          const dx = snap(pt.x - dragStart.current.x);
          const dy = snap(pt.y - dragStart.current.y);
          const moved = moveShape(dragShapeStart.current, dx, dy);
          setShapes((prev) => prev.map((s) => (s.id === selectedId ? moved : s)));
        } else if (dragMode.current === "rotate") {
          const bounds = getShapeBounds(shape);
          if (!bounds) return;
          const cx = bounds.x + bounds.width / 2;
          const cy = bounds.y + bounds.height / 2;
          let angle = Math.atan2(pt.y - cy, pt.x - cx) * (180 / Math.PI) + 90;
          setShapes((prev) =>
            prev.map((s) => (s.id === selectedId ? { ...s, rotation: angle } : s))
          );
        } else if (dragMode.current === "resize") {
          const resized = resizeShape(dragShapeStart.current, resizeHandle.current, dragStart.current, pt);
          if (resized) setShapes((prev) => prev.map((s) => (s.id === selectedId ? resized : s)));
        }
        return;
      }

      if (!currentShape.current) return;
      pt = snapPoint(pt);

      if (activeTool === "pen") {
        const pen = currentShape.current as PenShape;
        const lastPt = pen.points[pen.points.length - 1];
        if (lastPt.x !== pt.x || lastPt.y !== pt.y) {
          currentShape.current = { ...pen, points: [...pen.points, pt] };
        }
      } else if (activeTool === "rect") {
        const start = dragStart.current;
        const x = Math.min(start.x, pt.x);
        const y = Math.min(start.y, pt.y);
        const width = Math.abs(pt.x - start.x);
        const height = Math.abs(pt.y - start.y);
        currentShape.current = { ...currentShape.current, x, y, width, height } as RectShape;
      } else if (activeTool === "ellipse") {
        const start = dragStart.current;
        const rx = Math.abs(pt.x - start.x) / 2;
        const ry = Math.abs(pt.y - start.y) / 2;
        const cx = (start.x + pt.x) / 2;
        const cy = (start.y + pt.y) / 2;
        currentShape.current = { ...currentShape.current, cx, cy, rx, ry } as EllipseShape;
      } else if (activeTool === "line") {
        currentShape.current = { ...currentShape.current, x2: pt.x, y2: pt.y } as LineShape;
      }

      const canvas = canvasEl.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (preferences.showGrid) {
        ctx.fillStyle = isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";
        const size = preferences.gridSize;
        for (let x = size; x < canvas.width; x += size) {
          for (let y = size; y < canvas.height; y += size) {
            ctx.beginPath();
            ctx.arc(x, y, 1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      shapes.forEach((s) => renderShape(ctx, s));
      if (currentShape.current) renderShape(ctx, currentShape.current);
    }

    function onPointerUp(e: MouseEvent | TouchEvent) {
      if (!isDrawing.current) return;
      isDrawing.current = false;

      if (activeTool === "eraser") {
        dragMode.current = "none";
        return;
      }

      if (activeTool === "select") {
        if (dragMode.current === "move" || dragMode.current === "resize" || dragMode.current === "rotate") {
          const shape = shapes.find(s => s.id === selectedId);
          if (shape) {
            pendingSaves.current.set(shape.id, shape);
            queueSync();
          }
          pushHistory([...shapes]);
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
          setShapes(newShapes);
          pushHistory(newShapes);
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
        };
        pendingSaves.current.set(newShape.id, newShape);
        const newShapes = [...shapes, newShape];
        setShapes(newShapes);
        pushHistory(newShapes);
        queueSync();
      }
      setEditingTextId(null);
      setTextInput("");
    }

    function moveShape(shape: Shape, dx: number, dy: number): Shape {
      switch (shape.type) {
        case "pen":
          return { ...shape, points: shape.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
        case "rect":
          return { ...shape, x: shape.x + dx, y: shape.y + dy };
        case "ellipse":
          return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy };
        case "line":
          return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy, x2: shape.x2 + dx, y2: shape.y2 + dy };
        case "text":
          return { ...shape, x: shape.x + dx, y: shape.y + dy };
      }
    }

    function resizeShape(shape: Shape, handle: number, start: Point, current: Point): Shape | null {
      const bounds = getShapeBounds(shape);
      if (!bounds) return null;
      const dx = current.x - start.x;
      const dy = current.y - start.y;

      if (shape.type === "rect") {
        let { x, y, width, height } = shape;
        switch (handle) {
          case 0: x += dx; y += dy; width -= dx; height -= dy; break;
          case 1: y += dy; height -= dy; break;
          case 2: y += dy; width += dx; height -= dy; break;
          case 3: width += dx; break;
          case 4: width += dx; height += dy; break;
          case 5: height += dy; break;
          case 6: x += dx; width -= dx; height += dy; break;
          case 7: x += dx; width -= dx; break;
        }
        return { ...shape, x, y, width: Math.max(10, width), height: Math.max(10, height) };
      }
      if (shape.type === "ellipse") {
        const rx = Math.max(5, shape.rx + dx / 2);
        const ry = Math.max(5, shape.ry + dy / 2);
        return { ...shape, rx, ry };
      }
      if (shape.type === "line") {
        if (handle <= 1) return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy };
        return { ...shape, x2: shape.x2 + dx, y2: shape.y2 + dy };
      }
      return shape;
    }

    useEffect(() => {
      function resize() {
        const canvas = canvasEl.current;
        const container = containerRef.current;
        if (!canvas || !container) return;
        const { width, height } = container.getBoundingClientRect();
        canvas.width = width;
        canvas.height = height;
        setShapes((s) => [...s]);
      }
      resize();
      window.addEventListener("resize", resize);
      return () => window.removeEventListener("resize", resize);
    }, []);

    const cursor =
      activeTool === "pen" ? "crosshair"
      : activeTool === "eraser" ? "cell"
      : activeTool === "text" ? "text"
      : activeTool === "select" ? "default"
      : "crosshair";

    return (
      <div ref={containerRef} className="w-full h-full relative">
        <canvas
          ref={canvasEl}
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
              if (e.key === "Escape") { setEditingTextId(null); setTextInput(""); }
            }}
            onBlur={commitText}
            style={{
              position: "absolute",
              left: textPos.x,
              top: textPos.y - 10,
              fontSize: 18 + activeStrokeWidth * 1.5,
              color: activeColor,
              background: "transparent",
              border: "none",
              outline: "2px dashed #4F46E5",
              outlineOffset: "4px",
              borderRadius: "2px",
              fontFamily: "Inter var, sans-serif",
              minWidth: 120,
              padding: "2px 4px",
            }}
            placeholder="Type here…"
          />
        )}
      </div>
    );
  }
);
