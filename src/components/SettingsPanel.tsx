import {
  X,
  Gear,
  GridFour,
  Magnet,
  Selection,
  TextAa,
  Check,
  Sun,
  Moon,
  Palette,
} from "@phosphor-icons/react";
import { m, AnimatePresence } from "framer-motion";
import { UserPreferences, SaveStatus } from "../canvas/types";

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  updatePreference: <K extends keyof UserPreferences>(
    key: K,
    value: UserPreferences[K],
  ) => void;
  updatedAt: number;
  saveStatus: SaveStatus;
  onRetry: () => void;
}

export function SettingsPanel({
  isOpen,
  onClose,
  preferences,
  updatePreference,
  updatedAt,
  saveStatus,
  onRetry,
}: SettingsPanelProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/5 backdrop-blur-[1px] z-20"
          />
          <m.div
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
              <button
                onClick={onClose}
                className="text-text-muted hover:text-text-main"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-6">
              {/* Theme Settings */}
              <div className="space-y-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
                  <Palette size={14} />
                  Appearance
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(["dark", "light"] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => updatePreference("theme", t)}
                      className={`p-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border-2 transition-all ${
                        preferences.theme === t
                          ? "border-primary bg-primary/5 text-primary"
                          : "border-transparent bg-canvas/50 hover:border-border-subtle"
                      }`}
                    >
                      {t === "dark" ? (
                        <Moon size={16} weight="fill" />
                      ) : (
                        <Sun size={16} weight="fill" />
                      )}
                      <span className="capitalize">{t}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Grid Settings */}
              <div className="space-y-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
                  <GridFour size={14} />
                  Canvas Grid & Pattern
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between p-2 rounded-xl bg-canvas/50 border border-transparent hover:border-border-subtle transition-all">
                    <span className="text-xs font-medium">Show Background</span>
                    <button
                      onClick={() =>
                        updatePreference("showGrid", !preferences.showGrid)
                      }
                      className={`w-10 h-5 rounded-full transition-colors relative ${preferences.showGrid ? "bg-primary" : "bg-border-subtle"}`}
                    >
                      <m.div
                        animate={{ x: preferences.showGrid ? 22 : 2 }}
                        className="absolute top-1 w-3 h-3 bg-white rounded-full"
                      />
                    </button>
                  </div>
                  {preferences.showGrid && (
                    <>
                      <div className="space-y-2 px-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-text-muted uppercase">
                            Pattern
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {(["dots", "lines", "none"] as const).map((p) => (
                            <button
                              key={p}
                              onClick={() =>
                                updatePreference("backgroundPattern", p)
                              }
                              className={`p-1.5 rounded-lg text-[10px] font-bold capitalize border-2 transition-all ${
                                preferences.backgroundPattern === p
                                  ? "border-primary bg-primary/5 text-primary"
                                  : "border-transparent bg-canvas/50"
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
                          type="range"
                          min="12"
                          max="64"
                          step="4"
                          value={preferences.gridSize}
                          onChange={(e) =>
                            updatePreference(
                              "gridSize",
                              parseInt(e.target.value),
                            )
                          }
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
                      onClick={() =>
                        updatePreference("snapToGrid", !preferences.snapToGrid)
                      }
                      className={`w-10 h-5 rounded-full transition-colors relative ${preferences.snapToGrid ? "bg-primary" : "bg-border-subtle"}`}
                    >
                      <m.div
                        animate={{ x: preferences.snapToGrid ? 22 : 2 }}
                        className="absolute top-1 w-3 h-3 bg-white rounded-full"
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Stroke Settings */}
              <div className="space-y-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
                  <Selection size={14} />
                  Default Stroke Style
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(["solid", "dashed", "dotted"] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => updatePreference("defaultStrokeStyle", s)}
                      className={`p-2 rounded-xl text-xs font-medium border-2 transition-all capitalize ${
                        preferences.defaultStrokeStyle === s
                          ? "border-primary bg-primary/5 text-primary"
                          : "border-transparent bg-canvas/50 hover:border-border-subtle"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Typography Settings */}
              <div className="space-y-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
                  <TextAa size={14} />
                  Default Font
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(["sans", "serif", "mono", "handwritten"] as const).map(
                    (font) => (
                      <button
                        key={font}
                        onClick={() => updatePreference("defaultFont", font)}
                        className={`p-2 rounded-xl text-xs font-medium border-2 transition-all capitalize ${
                          preferences.defaultFont === font
                            ? "border-primary bg-primary/5 text-primary"
                            : "border-transparent bg-canvas/50 hover:border-border-subtle"
                        }`}
                      >
                        {font}
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>

            <div className="p-4 bg-canvas/30 text-[10px] text-text-muted flex justify-between items-center">
              <span>
                Last updated: {new Date(updatedAt).toLocaleTimeString()}
              </span>
              {saveStatus === "error" ? (
                <button
                  onClick={onRetry}
                  className="flex items-center gap-1 font-bold text-red-500 hover:underline"
                >
                  <Check size={10} weight="bold" /> NOT SAVED · RETRY
                </button>
              ) : (
                <span
                  className={`flex items-center gap-1 font-bold ${saveStatus === "saving" ? "text-text-muted" : "text-green-500"}`}
                >
                  <Check size={10} weight="bold" />
                  {saveStatus === "saving" ? "SAVING…" : "SAVED"}
                </span>
              )}
            </div>
          </m.div>
        </>
      )}
    </AnimatePresence>
  );
}
