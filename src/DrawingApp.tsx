import { useRef, useCallback, useEffect, useReducer, useState } from "react";
import { Canvas, CanvasRef } from "./canvas/Canvas";
import { Toolbar } from "./canvas/Toolbar";
import {
  Tool,
  Color,
  StrokeWidth,
  UserPreferences,
  StrokeStyle,
  DEFAULT_PREFERENCES,
  SaveStatus,
} from "./canvas/types";
import { PencilCircle } from "@phosphor-icons/react";
import { useQuery, useMutation, useConvexAuth } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import * as idb from "idb-keyval";
import { Dashboard } from "./Dashboard";
import { Header } from "./components/Header";
import { SettingsPanel } from "./components/SettingsPanel";
import { AuthModal } from "./components/AuthModal";
import { StickerPicker } from "./components/StickerPicker";
import { canvasReducer, initialCanvasState } from "./canvas/canvasReducer";

const COLORS: Color[] = [
  { name: "Snow", value: "#ffffff" },
  { name: "Pink", value: "#ffb3ba" },
  { name: "Orange", value: "#ffdfba" },
  { name: "Yellow", value: "#ffffba" },
  { name: "Green", value: "#baffc9" },
  { name: "Blue", value: "#bae1ff" },
  { name: "Purple", value: "#d5baff" },
  { name: "Ink", value: "#4a4a4a" },
];

const STROKE_WIDTHS: StrokeWidth[] = [
  { label: "S", value: 2 },
  { label: "M", value: 5 },
  { label: "L", value: 10 },
];

const DRAWING_ID_KEY = "voiddraw_current_id";

/**
 * Coalesce writes (name, preferences) so typing and dragging a slider do not
 * become one server mutation per event. Flushes the last pending write on unmount.
 */
function useDebouncedWrite(delay = 400) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const last = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      last.current?.();
    },
    [],
  );
  return useCallback(
    (write: () => void) => {
      last.current = write;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        last.current = null;
        write();
      }, delay);
    },
    [delay],
  );
}

type AppState = {
  drawingId: string | null;
  isAuthModalOpen: boolean;
  isDashboardOpen: boolean;
  isSettingsOpen: boolean;
  localPreferences: UserPreferences;
  localName: string;
  activeTool: Tool;
  activeColor: Color;
  activeStrokeWidth: StrokeWidth;
  activeStrokeStyle: StrokeStyle;
};

type AppAction =
  | { type: "SET_DRAWING_ID"; id: string | null }
  | { type: "SET_AUTH_MODAL"; open: boolean }
  | { type: "SET_DASHBOARD"; open: boolean }
  | { type: "TOGGLE_SETTINGS" }
  | { type: "SET_SETTINGS"; open: boolean }
  | { type: "SET_LOCAL_PREFS"; prefs: UserPreferences }
  | { type: "SET_LOCAL_NAME"; name: string }
  | { type: "SET_TOOL"; tool: Tool }
  | { type: "SET_COLOR"; color: Color }
  | { type: "SET_STROKE_WIDTH"; width: StrokeWidth }
  | { type: "SET_STROKE_STYLE"; style: StrokeStyle };

function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "SET_DRAWING_ID":
      return { ...state, drawingId: action.id };
    case "SET_AUTH_MODAL":
      return { ...state, isAuthModalOpen: action.open };
    case "SET_DASHBOARD":
      return { ...state, isDashboardOpen: action.open };
    case "TOGGLE_SETTINGS":
      return { ...state, isSettingsOpen: !state.isSettingsOpen };
    case "SET_SETTINGS":
      return { ...state, isSettingsOpen: action.open };
    case "SET_LOCAL_PREFS":
      return { ...state, localPreferences: action.prefs };
    case "SET_LOCAL_NAME":
      return { ...state, localName: action.name };
    case "SET_TOOL":
      return { ...state, activeTool: action.tool };
    case "SET_COLOR":
      return { ...state, activeColor: action.color };
    case "SET_STROKE_WIDTH":
      return { ...state, activeStrokeWidth: action.width };
    case "SET_STROKE_STYLE":
      return { ...state, activeStrokeStyle: action.style };
    default:
      return state;
  }
}

export default function DrawingApp() {
  const canvasRef = useRef<CanvasRef>(null);
  const { isAuthenticated, isLoading } = useConvexAuth();

  const [canvasState, canvasDispatch] = useReducer(
    canvasReducer,
    initialCanvasState,
  );

  const [state, dispatch] = useReducer(appReducer, {
    drawingId: localStorage.getItem(DRAWING_ID_KEY),
    isAuthModalOpen: false,
    isDashboardOpen: false,
    isSettingsOpen: false,
    localPreferences: DEFAULT_PREFERENCES,
    localName: "Untitled (Local)",
    activeTool: "pen",
    activeColor: COLORS[0],
    activeStrokeWidth: STROKE_WIDTHS[1],
    activeStrokeStyle: "solid",
  });

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [prefDraft, setPrefDraft] = useState<UserPreferences | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [isStickerOpen, setIsStickerOpen] = useState(false);
  const scheduleWrite = useDebouncedWrite();

  const {
    drawingId,
    isAuthModalOpen,
    isDashboardOpen,
    isSettingsOpen,
    localPreferences,
    localName,
    activeTool,
    activeColor,
    activeStrokeWidth,
    activeStrokeStyle,
  } = state;

  const canUndo = canvasState.historyIndex > 0;
  const canRedo = canvasState.historyIndex < canvasState.history.length - 1;

  // --- Convex Hooks ---
  const updateDrawing = useMutation(api.drawings.updateMetadata);
  const drawingData = useQuery(
    api.drawings.getDrawing,
    isAuthenticated && drawingId && drawingId !== "local"
      ? { id: drawingId as Id<"drawings"> }
      : "skip",
  );

  // --- Effect: Load Local Preferences ---
  useEffect(() => {
    if (!isAuthenticated) {
      void idb.get<UserPreferences>("voiddraw_prefs_local").then((prefs) => {
        if (prefs) dispatch({ type: "SET_LOCAL_PREFS", prefs });
      });
      void idb.get<string>("voiddraw_name_local").then((name) => {
        if (name) dispatch({ type: "SET_LOCAL_NAME", name });
      });
    }
  }, [isAuthenticated]);

  // --- Effect: Handle Initial Drawing ID ---
  useEffect(() => {
    if (!isLoading) {
      if (isAuthenticated) {
        if (!drawingId || drawingId === "local") {
          dispatch({ type: "SET_DASHBOARD", open: true });
        }
      } else {
        dispatch({ type: "SET_DRAWING_ID", id: "local" });
        localStorage.setItem(DRAWING_ID_KEY, "local");
      }
    }
  }, [isAuthenticated, isLoading, drawingId]);

  // --- Effect: Drop drafts when switching drawings ---
  useEffect(() => {
    setNameDraft(null);
    setPrefDraft(null);
  }, [drawingId]);

  // --- Derived preferences and metadata ---
  const cloudPrefs = isAuthenticated && drawingData?.preferences;
  const preferences: UserPreferences =
    isAuthenticated && (cloudPrefs || prefDraft)
      ? { ...DEFAULT_PREFERENCES, ...cloudPrefs, ...prefDraft }
      : localPreferences;
  const metadata = {
    name:
      nameDraft ??
      (isAuthenticated && drawingData?.name ? drawingData.name : localName),
    updatedAt:
      isAuthenticated && drawingData
        ? (drawingData.updatedAt ?? drawingData._creationTime)
        : Date.now(),
  };
  const isCloudDrawing = Boolean(
    isAuthenticated && drawingId && drawingId !== "local",
  );

  // --- Effect: Apply Theme ---
  useEffect(() => {
    if (preferences.theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [preferences.theme]);

  const handleUndo = useCallback(() => canvasRef.current?.undo(), []);
  const handleRedo = useCallback(() => canvasRef.current?.redo(), []);
  const handleDelete = useCallback(
    () => canvasRef.current?.deleteSelected(),
    [],
  );
  const handleDuplicate = useCallback(
    () => canvasRef.current?.duplicateSelected(),
    [],
  );
  const handleBringToFront = useCallback(
    () => canvasRef.current?.reorder("front"),
    [],
  );
  const handleSendToBack = useCallback(
    () => canvasRef.current?.reorder("back"),
    [],
  );
  const handleExport = useCallback(
    () => canvasRef.current?.exportPDF(metadata.name),
    [metadata.name],
  );

  const updatePreference = useCallback(
    <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
      const newPrefs = { ...preferences, [key]: value };
      if (isCloudDrawing) {
        // Show the change immediately, and write it once the user stops moving.
        setPrefDraft(newPrefs);
        scheduleWrite(
          () =>
            void updateDrawing({
              id: drawingId as Id<"drawings">,
              preferences: newPrefs,
            }),
        );
      } else {
        dispatch({ type: "SET_LOCAL_PREFS", prefs: newPrefs });
        scheduleWrite(() => void idb.set("voiddraw_prefs_local", newPrefs));
      }
    },
    [
      preferences,
      isCloudDrawing,
      drawingId,
      updateDrawing,
      scheduleWrite,
      dispatch,
    ],
  );

  const handleNameChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newName = e.target.value;
      setNameDraft(newName);
      if (isCloudDrawing) {
        scheduleWrite(
          () =>
            void updateDrawing({
              id: drawingId as Id<"drawings">,
              name: newName,
            }),
        );
      } else {
        dispatch({ type: "SET_LOCAL_NAME", name: newName });
        scheduleWrite(() => void idb.set("voiddraw_name_local", newName));
      }
    },
    [isCloudDrawing, drawingId, updateDrawing, scheduleWrite, dispatch],
  );

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-canvas flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-primary flex items-center justify-center shadow-lg animate-pulse">
            <PencilCircle size={32} weight="fill" className="text-white" />
          </div>
          <p className="text-text-muted font-medium animate-pulse">
            Entering the void...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-canvas flex flex-col overflow-hidden text-text-main font-sans">
      <Header
        name={metadata.name}
        onNameChange={handleNameChange}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        onExport={handleExport}
        isAuthenticated={isAuthenticated}
        onOpenDashboard={() => dispatch({ type: "SET_DASHBOARD", open: true })}
        onToggleSettings={() => dispatch({ type: "TOGGLE_SETTINGS" })}
        isSettingsOpen={isSettingsOpen}
        onOpenAuth={() => dispatch({ type: "SET_AUTH_MODAL", open: true })}
        saveStatus={saveStatus}
      />

      <SettingsPanel
        isOpen={isSettingsOpen}
        onClose={() => dispatch({ type: "SET_SETTINGS", open: false })}
        preferences={preferences}
        updatePreference={updatePreference}
        updatedAt={metadata.updatedAt}
        saveStatus={saveStatus}
        onRetry={() => canvasRef.current?.retrySave()}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => dispatch({ type: "SET_AUTH_MODAL", open: false })}
      />

      {isDashboardOpen && (
        <Dashboard
          onClose={() => dispatch({ type: "SET_DASHBOARD", open: false })}
          onSelect={(id) => {
            dispatch({ type: "SET_DRAWING_ID", id });
            localStorage.setItem(DRAWING_ID_KEY, id);
            dispatch({ type: "SET_DASHBOARD", open: false });
          }}
          currentId={drawingId}
        />
      )}

      {/* Canvas area */}
      <div className="flex-1 relative overflow-hidden">
        <Canvas
          ref={canvasRef}
          drawingId={drawingId}
          activeTool={activeTool}
          activeColor={activeColor.value}
          activeStrokeWidth={activeStrokeWidth.value}
          activeStrokeStyle={activeStrokeStyle}
          isDarkMode={preferences.theme === "dark"}
          preferences={preferences}
          canvasState={canvasState}
          dispatch={canvasDispatch}
          onSaveStatusChange={setSaveStatus}
        />
      </div>

      {/* Toolbar */}
      <Toolbar
        activeTool={activeTool}
        onToolChange={(tool) => dispatch({ type: "SET_TOOL", tool })}
        colors={COLORS}
        activeColor={activeColor}
        onColorChange={(color) => dispatch({ type: "SET_COLOR", color })}
        strokeWidths={STROKE_WIDTHS}
        activeStrokeWidth={activeStrokeWidth}
        onStrokeWidthChange={(width) =>
          dispatch({ type: "SET_STROKE_WIDTH", width })
        }
        strokeStyle={activeStrokeStyle}
        onStrokeStyleChange={(style) =>
          dispatch({ type: "SET_STROKE_STYLE", style })
        }
        onDelete={handleDelete}
        onDuplicate={handleDuplicate}
        onOpenStickers={() => setIsStickerOpen(true)}
        onBringToFront={handleBringToFront}
        onSendToBack={handleSendToBack}
      />

      {isStickerOpen && (
        <StickerPicker
          onClose={() => setIsStickerOpen(false)}
          onPick={(def) => {
            canvasRef.current?.addSticker(def);
            dispatch({ type: "SET_TOOL", tool: "select" });
            setIsStickerOpen(false);
          }}
        />
      )}
    </div>
  );
}
