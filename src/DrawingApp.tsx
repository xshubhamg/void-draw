import { useRef, useState, useCallback, useEffect } from "react";
import { Canvas, CanvasRef } from "./canvas/Canvas";
import { Toolbar } from "./canvas/Toolbar";
import { Tool, Color, StrokeWidth, UserPreferences, StrokeStyle } from "./canvas/types";
import { 
  ArrowCounterClockwise, 
  ArrowClockwise, 
  Sun, 
  Moon, 
  DownloadSimple,
  PencilCircle,
  Gear,
  X,
  Check,
  GridFour,
  TextAa,
  FloppyDisk,
  Magnet,
  Selection,
  User,
  SignIn,
  SignOut,
  FolderOpen,
} from "@phosphor-icons/react";
import { motion, AnimatePresence } from "framer-motion";
import { useQuery, useMutation, useConvexAuth } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { SignInForm } from "./SignInForm";
import { SignOutButton } from "./SignOutButton";
import * as idb from "idb-keyval";
import { Dashboard } from "./Dashboard";

const COLORS: Color[] = [
  { name: "Ink", value: "#4a4a4a" },
  { name: "Pink", value: "#ffb3ba" },
  { name: "Orange", value: "#ffdfba" },
  { name: "Yellow", value: "#ffffba" },
  { name: "Green", value: "#baffc9" },
  { name: "Blue", value: "#bae1ff" },
  { name: "Purple", value: "#d5baff" },
  { name: "Snow", value: "#ffffff" },
];

const STROKE_WIDTHS: StrokeWidth[] = [
  { label: "S", value: 2 },
  { label: "M", value: 5 },
  { label: "L", value: 10 },
];

const DEFAULT_PREFERENCES: UserPreferences = {
  showGrid: true,
  gridSize: 24,
  snapToGrid: false,
  defaultFont: "sans",
  defaultStrokeStyle: "solid",
  backgroundPattern: "dots",
  autoSave: true,
};

const DRAWING_ID_KEY = "voiddraw_current_id";

export default function DrawingApp() {
  const canvasRef = useRef<CanvasRef>(null);
  const { isAuthenticated, isLoading } = useConvexAuth();

  // --- State ---
  const [drawingId, setDrawingId] = useState<string | null>(() => {
    return localStorage.getItem(DRAWING_ID_KEY);
  });
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [localPreferences, setLocalPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [localName, setLocalName] = useState("Untitled (Local)");

  // --- Convex Hooks ---
  const createDrawing = useMutation(api.drawings.createDrawing);
  const updateDrawing = useMutation(api.drawings.updateMetadata);
  const drawingData = useQuery(
    api.drawings.getDrawing, 
    isAuthenticated && drawingId && drawingId !== "local" ? { id: drawingId as Id<"drawings"> } : "skip"
  );

  // --- Effect: Load Local Preferences ---
  useEffect(() => {
    if (!isAuthenticated) {
      void idb.get<UserPreferences>("voiddraw_prefs_local").then((prefs) => {
        if (prefs) setLocalPreferences(prefs);
      });
      void idb.get<string>("voiddraw_name_local").then((name) => {
        if (name) setLocalName(name);
      });
    }
  }, [isAuthenticated]);

  // --- Effect: Handle Initial Drawing ID ---
  useEffect(() => {
    if (!isLoading) {
      if (isAuthenticated) {
        // If logged in but no cloud ID, we don't auto-create one here.
        // The user should pick one from Dashboard or create one.
        if (!drawingId || drawingId === "local") {
          setIsDashboardOpen(true);
        }
      } else {
        // If not logged in, always use "local"
        setDrawingId("local");
        localStorage.setItem(DRAWING_ID_KEY, "local");
      }
    }
  }, [isAuthenticated, isLoading, drawingId]);

  // Derived state
  const preferences = (isAuthenticated && drawingData?.preferences) ? drawingData.preferences : localPreferences;
  const metadata = {
    name: (isAuthenticated && drawingData?.name) ? drawingData.name : localName,
    updatedAt: (isAuthenticated && drawingData?._creationTime) ? drawingData._creationTime : Date.now(),
  };

  const [activeTool, setActiveTool] = useState<Tool>("pen");
  const [activeColor, setActiveColor] = useState<Color>(COLORS[0]);
  const [activeStrokeWidth, setActiveStrokeWidth] = useState<StrokeWidth>(STROKE_WIDTHS[1]);
  const [activeStrokeStyle, setActiveStrokeStyle] = useState<StrokeStyle>(preferences.defaultStrokeStyle);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const handleUndo = useCallback(() => canvasRef.current?.undo(), []);
  const handleRedo = useCallback(() => canvasRef.current?.redo(), []);
  const handleDelete = useCallback(() => canvasRef.current?.deleteSelected(), []);
  const handleExport = useCallback(() => canvasRef.current?.exportPDF(metadata.name), [metadata.name]);

  const updatePreference = <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
    const newPrefs = { ...preferences, [key]: value };
    if (isAuthenticated && drawingId && drawingId !== "local") {
      void updateDrawing({ id: drawingId as Id<"drawings">, preferences: newPrefs });
    } else {
      setLocalPreferences(newPrefs);
      void idb.set("voiddraw_prefs_local", newPrefs);
    }
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newName = e.target.value;
    if (isAuthenticated && drawingId && drawingId !== "local") {
      void updateDrawing({ id: drawingId as Id<"drawings">, name: newName });
    } else {
      setLocalName(newName);
      void idb.set("voiddraw_name_local", newName);
    }
  };

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-canvas flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-primary flex items-center justify-center shadow-lg animate-pulse">
            <PencilCircle size={32} weight="fill" className="text-white" />
          </div>
          <p className="text-text-muted font-medium animate-pulse">Entering the void...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-canvas flex flex-col overflow-hidden text-text-main font-sans">
      {/* Header */}
      <motion.div 
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="flex items-center justify-between px-4 py-2 bg-surface border-b border-border-subtle shadow-sm z-30"
      >
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center shadow-sm flex-shrink-0">
            <PencilCircle size={20} weight="fill" className="text-white" />
          </div>
          <div className="flex items-center gap-2 overflow-hidden">
            <span className="font-bold tracking-tight text-text-main text-base hidden sm:inline">voiddraw</span>
            <span className="text-border-subtle font-light text-xl hidden sm:inline">/</span>
            <input
              type="text"
              value={metadata.name}
              onChange={handleNameChange}
              className="bg-transparent border-none outline-none font-medium text-sm text-text-muted hover:text-text-main focus:text-text-main transition-colors w-32 sm:w-48 truncate"
              placeholder="Project name..."
            />
          </div>
        </div>
        
        <div className="flex items-center gap-1 sm:gap-2">
          <div className="flex items-center bg-canvas/50 rounded-xl p-1 gap-0.5">
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="p-1.5 rounded-lg text-text-muted hover:bg-surface hover:text-text-main disabled:opacity-20 disabled:cursor-not-allowed transition-all"
            >
              <ArrowCounterClockwise size={18} weight="bold" />
            </button>
            <button
              onClick={handleRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className="p-1.5 rounded-lg text-text-muted hover:bg-surface hover:text-text-main disabled:opacity-20 disabled:cursor-not-allowed transition-all"
            >
              <ArrowClockwise size={18} weight="bold" />
            </button>
          </div>
          
          <div className="flex items-center gap-1 sm:gap-2 ml-1 sm:ml-2">
            {isAuthenticated && (
              <button
                onClick={() => setIsDashboardOpen(true)}
                title="My Drawings"
                className="p-1.5 rounded-lg text-text-muted hover:bg-canvas hover:text-text-main transition-all"
              >
                <FolderOpen size={20} weight="bold" />
              </button>
            )}

            <button
              onClick={handleExport}
              title="Export to PDF"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/10 text-primary hover:bg-primary hover:text-white rounded-xl transition-all text-xs font-semibold"
            >
              <DownloadSimple size={16} weight="bold" />
              <span className="hidden sm:inline">Export</span>
            </button>
            
            <button
              onClick={() => setIsSettingsOpen(!isSettingsOpen)}
              title="Settings"
              className={`p-1.5 rounded-lg transition-all ${isSettingsOpen ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-canvas hover:text-text-main'}`}
            >
              <Gear size={20} weight={isSettingsOpen ? "fill" : "bold"} />
            </button>

            <div className="w-[1px] h-6 bg-border-subtle mx-1" />

            {isAuthenticated ? (
              <SignOutButton />
            ) : (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white rounded-xl hover:bg-primary-hover transition-all text-xs font-bold shadow-sm"
              >
                <SignIn size={16} weight="bold" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>

      {/* Settings Panel */}
      <AnimatePresence>
        {isSettingsOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSettingsOpen(false)}
              className="fixed inset-0 bg-black/5 backdrop-blur-[1px] z-20"
            />
            <motion.div
              initial={{ x: 300, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 300, opacity: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed right-4 top-16 bottom-24 w-72 bg-surface/95 backdrop-blur-md border border-border-subtle rounded-2xl shadow-2xl z-20 overflow-hidden flex flex-col"
            >
              <div className="p-4 border-b border-border-subtle flex items-center justify-between">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Gear size={18} weight="fill" className="text-primary" />
                  Preferences
                </h3>
                <button onClick={() => setIsSettingsOpen(false)} className="text-text-muted hover:text-text-main">
                  <X size={18} />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-4 space-y-6">
                {/* Grid Settings */}
                <div className="space-y-3">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
                    <GridFour size={14} />
                    Canvas Grid & Pattern
                  </label>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between p-2 rounded-xl bg-canvas/50 border border-transparent hover:border-border-subtle transition-all">
                      <span className="text-xs font-medium">Show Background</span>
                      <button 
                        onClick={() => updatePreference("showGrid", !preferences.showGrid)}
                        className={`w-10 h-5 rounded-full transition-colors relative ${preferences.showGrid ? 'bg-primary' : 'bg-border-subtle'}`}
                      >
                        <motion.div 
                          animate={{ x: preferences.showGrid ? 22 : 2 }}
                          className="absolute top-1 w-3 h-3 bg-white rounded-full"
                        />
                      </button>
                    </div>
                    {preferences.showGrid && (
                      <>
                        <div className="space-y-2 px-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-text-muted uppercase">Pattern</span>
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {(["dots", "lines", "none"] as const).map((p) => (
                              <button
                                key={p}
                                onClick={() => updatePreference("backgroundPattern", p)}
                                className={`p-1.5 rounded-lg text-[10px] font-bold capitalize border-2 transition-all ${
                                  preferences.backgroundPattern === p 
                                    ? 'border-primary bg-primary/5 text-primary' 
                                    : 'border-transparent bg-canvas/50'
                                }`}
                              >
                                {p}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center justify-between p-2 rounded-xl bg-canvas/50 border border-transparent hover:border-border-subtle transition-all">
                          <span className="text-xs font-medium">Grid Size</span>
                          <input 
                            type="range" min="12" max="64" step="4" 
                            value={preferences.gridSize}
                            onChange={(e) => updatePreference("gridSize", parseInt(e.target.value))}
                            className="w-24 accent-primary"
                          />
                        </div>
                      </>
                    )}
                    <div className="flex items-center justify-between p-2 rounded-xl bg-canvas/50 border border-transparent hover:border-border-subtle transition-all">
                      <span className="text-xs font-medium flex items-center gap-1">
                        <Magnet size={14} /> Snap to Grid
                      </span>
                      <button 
                        onClick={() => updatePreference("snapToGrid", !preferences.snapToGrid)}
                        className={`w-10 h-5 rounded-full transition-colors relative ${preferences.snapToGrid ? 'bg-primary' : 'bg-border-subtle'}`}
                      >
                        <motion.div 
                          animate={{ x: preferences.snapToGrid ? 22 : 2 }}
                          className="absolute top-1 w-3 h-3 bg-white rounded-full"
                        />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Stroke Settings */}
                <div className="space-y-3">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
                    <Selection size={14} />
                    Default Stroke Style
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(["solid", "dashed", "dotted"] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => updatePreference("defaultStrokeStyle", s)}
                        className={`p-2 rounded-xl text-xs font-medium border-2 transition-all capitalize ${
                          preferences.defaultStrokeStyle === s 
                            ? 'border-primary bg-primary/5 text-primary' 
                            : 'border-transparent bg-canvas/50 hover:border-border-subtle'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Typography Settings */}
                <div className="space-y-3">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
                    <TextAa size={14} />
                    Default Font
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["sans", "serif", "mono", "handwritten"] as const).map((font) => (
                      <button
                        key={font}
                        onClick={() => updatePreference("defaultFont", font)}
                        className={`p-2 rounded-xl text-xs font-medium border-2 transition-all capitalize ${
                          preferences.defaultFont === font 
                            ? 'border-primary bg-primary/5 text-primary' 
                            : 'border-transparent bg-canvas/50 hover:border-border-subtle'
                        }`}
                      >
                        {font}
                      </button>
                    ))}
                  </div>
                </div>

                {/* General Settings */}
                <div className="space-y-3">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
                    <FloppyDisk size={14} />
                    System
                  </label>
                  <div className="flex items-center justify-between p-2 rounded-xl bg-canvas/50 border border-transparent hover:border-border-subtle transition-all">
                    <span className="text-xs font-medium">Auto-save to Local</span>
                    <button 
                      onClick={() => updatePreference("autoSave", !preferences.autoSave)}
                      className={`w-10 h-5 rounded-full transition-colors relative ${preferences.autoSave ? 'bg-primary' : 'bg-border-subtle'}`}
                    >
                      <motion.div 
                        animate={{ x: preferences.autoSave ? 22 : 2 }}
                        className="absolute top-1 w-3 h-3 bg-white rounded-full"
                      />
                    </button>
                  </div>
                </div>
              </div>
              
              <div className="p-4 bg-canvas/30 text-[10px] text-text-muted flex justify-between items-center">
                <span>Last updated: {new Date(metadata.updatedAt).toLocaleTimeString()}</span>
                <span className="flex items-center gap-1 text-green-500 font-bold">
                  <Check size={10} weight="bold" /> SAVED
                </span>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Auth Modal */}
      <AnimatePresence>
        {isAuthModalOpen && (
          <div className="fixed inset-0 flex items-center justify-center z-50">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAuthModalOpen(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative w-full max-w-md bg-surface p-8 rounded-3xl shadow-2xl border border-border-subtle"
            >
              <div className="flex flex-col items-center gap-4 mb-8">
                <div className="w-16 h-16 rounded-2xl bg-primary flex items-center justify-center shadow-lg">
                  <PencilCircle size={40} weight="fill" className="text-white" />
                </div>
                <div className="text-center">
                  <h2 className="text-2xl font-bold tracking-tight">Welcome to voiddraw</h2>
                  <p className="text-text-muted text-sm mt-1">Sign in to sync your drawings to the cloud</p>
                </div>
              </div>
              <SignInForm />
              <button 
                onClick={() => setIsAuthModalOpen(false)}
                className="absolute top-4 right-4 text-text-muted hover:text-text-main"
              >
                <X size={20} />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Dashboard Modal */}
      <AnimatePresence>
        {isDashboardOpen && (
          <Dashboard 
            onClose={() => setIsDashboardOpen(false)} 
            onSelect={(id) => {
              setDrawingId(id);
              localStorage.setItem(DRAWING_ID_KEY, id);
              setIsDashboardOpen(false);
            }}
            currentId={drawingId}
          />
        )}
      </AnimatePresence>

      {/* Canvas area */}
      <div className="flex-1 relative overflow-hidden">
        <Canvas
          ref={canvasRef}
          drawingId={drawingId}
          activeTool={activeTool}
          activeColor={activeColor.value}
          activeStrokeWidth={activeStrokeWidth.value}
          activeStrokeStyle={activeStrokeStyle}
          isDarkMode={true}
          preferences={preferences}
          onHistoryChange={(undo, redo) => {
            setCanUndo(undo);
            setCanRedo(redo);
          }}
        />
      </div>

      {/* Toolbar */}
      <Toolbar
        activeTool={activeTool}
        onToolChange={setActiveTool}
        colors={COLORS}
        activeColor={activeColor}
        onColorChange={setActiveColor}
        strokeWidths={STROKE_WIDTHS}
        activeStrokeWidth={activeStrokeWidth}
        onStrokeWidthChange={setActiveStrokeWidth}
        strokeStyle={activeStrokeStyle}
        onStrokeStyleChange={setActiveStrokeStyle}
        onDelete={handleDelete}
      />
    </div>
  );
}
