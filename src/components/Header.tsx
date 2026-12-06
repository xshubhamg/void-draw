import {
  ArrowCounterClockwise,
  ArrowClockwise,
  DownloadSimple,
  PencilCircle,
  Gear,
  FolderOpen,
  SignIn,
} from "@phosphor-icons/react";
import { m } from "framer-motion";
import { SignOutButton } from "../SignOutButton";
import { SaveStatus } from "../canvas/types";

interface HeaderProps {
  name: string;
  onNameChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onExport: () => void;
  isAuthenticated: boolean;
  onOpenDashboard: () => void;
  onToggleSettings: () => void;
  isSettingsOpen: boolean;
  onOpenAuth: () => void;
  saveStatus: SaveStatus;
}

export function Header({
  name,
  onNameChange,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onExport,
  isAuthenticated,
  onOpenDashboard,
  onToggleSettings,
  isSettingsOpen,
  onOpenAuth,
  saveStatus,
}: HeaderProps) {
  return (
    <m.div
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
          <span className="font-bold tracking-tight text-text-main text-base hidden sm:inline">
            voiddraw
          </span>
          <span className="text-border-subtle font-light text-xl hidden sm:inline">
            /
          </span>
          <input
            type="text"
            value={name}
            onChange={onNameChange}
            className="bg-transparent border-none outline-none font-medium text-sm text-text-muted hover:text-text-main focus:text-text-main transition-colors w-32 sm:w-48 truncate"
            placeholder="Project name..."
          />
          {saveStatus === "error" && (
            <span className="text-[10px] font-bold text-red-500 whitespace-nowrap">
              NOT SAVED
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        <div className="flex items-center bg-canvas/50 rounded-xl p-1 gap-0.5">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded-lg text-text-muted hover:bg-surface hover:text-text-main disabled:opacity-20 disabled:cursor-not-allowed transition-all"
          >
            <ArrowCounterClockwise size={18} weight="bold" />
          </button>
          <button
            onClick={onRedo}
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
              onClick={onOpenDashboard}
              title="My Drawings"
              className="p-1.5 rounded-lg text-text-muted hover:bg-canvas hover:text-text-main transition-all"
            >
              <FolderOpen size={20} weight="bold" />
            </button>
          )}

          <button
            onClick={onExport}
            title="Export to PDF"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/10 text-primary hover:bg-primary hover:text-white rounded-xl transition-all text-xs font-semibold"
          >
            <DownloadSimple size={16} weight="bold" />
            <span className="hidden sm:inline">Export</span>
          </button>

          <button
            onClick={onToggleSettings}
            title="Settings"
            className={`p-1.5 rounded-lg transition-all ${isSettingsOpen ? "bg-primary/10 text-primary" : "text-text-muted hover:bg-canvas hover:text-text-main"}`}
          >
            <Gear size={20} weight={isSettingsOpen ? "fill" : "bold"} />
          </button>

          <div className="w-[1px] h-6 bg-border-subtle mx-1" />

          {isAuthenticated ? (
            <SignOutButton />
          ) : (
            <button
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white rounded-xl hover:bg-primary-hover transition-all text-xs font-bold shadow-sm"
            >
              <SignIn size={16} weight="bold" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </m.div>
  );
}
