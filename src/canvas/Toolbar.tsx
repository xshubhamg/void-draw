import {
  Cursor,
  Pencil,
  Rectangle,
  Circle,
  LineSegment,
  Eraser,
  TextT,
  Sticker,
  Trash,
  Copy,
  StackPlus,
  StackMinus,
  LineSegments,
  DotsThreeOutline,
  Selection,
} from "@phosphor-icons/react";
import { Tool, Color, StrokeWidth, StrokeStyle } from "./types";
import { m, AnimatePresence } from "framer-motion";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface ToolbarProps {
  activeTool: Tool;
  onToolChange: (tool: Tool) => void;
  colors: Color[];
  activeColor: Color;
  onColorChange: (color: Color) => void;
  strokeWidths: StrokeWidth[];
  activeStrokeWidth: StrokeWidth;
  onStrokeWidthChange: (sw: StrokeWidth) => void;
  strokeStyle: StrokeStyle;
  onStrokeStyleChange: (style: StrokeStyle) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onOpenStickers: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
}

const TOOLS: { id: Tool; icon: any; label: string }[] = [
  { id: "select", icon: Cursor, label: "Select" },
  { id: "pen", icon: Pencil, label: "Pen" },
  { id: "rect", icon: Rectangle, label: "Rectangle" },
  { id: "ellipse", icon: Circle, label: "Ellipse" },
  { id: "line", icon: LineSegment, label: "Line" },
  { id: "text", icon: TextT, label: "Text" },
  { id: "eraser", icon: Eraser, label: "Eraser" },
];

export function Toolbar({
  activeTool,
  onToolChange,
  colors,
  activeColor,
  onColorChange,
  strokeWidths,
  activeStrokeWidth,
  onStrokeWidthChange,
  strokeStyle,
  onStrokeStyleChange,
  onDelete,
  onDuplicate,
  onOpenStickers,
  onBringToFront,
  onSendToBack,
}: ToolbarProps) {
  return (
    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3 z-20 w-auto max-w-[95vw]">
      {/* Main Tools */}
      <m.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.1, duration: 0.4 }}
        className="bg-surface/90 backdrop-blur-md border border-border-subtle p-1.5 rounded-2xl shadow-xl flex items-center gap-1"
      >
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              onClick={() => onToolChange(tool.id)}
              className={cn(
                "p-2.5 rounded-xl transition-all relative group",
                isActive
                  ? "bg-primary text-white shadow-md shadow-primary/20"
                  : "text-text-muted hover:bg-canvas hover:text-text-main",
              )}
              title={tool.label}
            >
              <Icon size={20} weight={isActive ? "fill" : "bold"} />
              <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-text-main text-surface text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
                {tool.label}
              </span>
            </button>
          );
        })}

        <div className="w-px h-6 bg-border-subtle mx-1" />

        <button
          onClick={onOpenStickers}
          className="p-2.5 rounded-xl text-text-muted hover:bg-canvas hover:text-text-main transition-all"
          title="Add a sticker"
        >
          <Sticker size={20} weight="bold" />
        </button>

        <button
          onClick={onDelete}
          className="p-2.5 rounded-xl text-text-muted hover:bg-red-50 hover:text-red-500 transition-all dark:hover:bg-red-950/30"
          title="Delete selected"
        >
          <Trash size={20} weight="bold" />
        </button>

        <button
          onClick={onDuplicate}
          className="p-2.5 rounded-xl text-text-muted hover:bg-canvas hover:text-text-main transition-all"
          title="Duplicate selected (Ctrl+D)"
        >
          <Copy size={20} weight="bold" />
        </button>

        <button
          onClick={onBringToFront}
          className="p-2.5 rounded-xl text-text-muted hover:bg-canvas hover:text-text-main transition-all"
          title="Bring to front (Ctrl+Shift+])"
        >
          <StackPlus size={20} weight="bold" />
        </button>

        <button
          onClick={onSendToBack}
          className="p-2.5 rounded-xl text-text-muted hover:bg-canvas hover:text-text-main transition-all"
          title="Send to back (Ctrl+Shift+[)"
        >
          <StackMinus size={20} weight="bold" />
        </button>
      </m.div>

      {/* Properties Bar */}
      <m.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2, duration: 0.4 }}
        className="bg-surface/90 backdrop-blur-md border border-border-subtle p-2 rounded-2xl shadow-lg flex items-center gap-4 overflow-x-auto no-scrollbar"
      >
        {/* Color Palette */}
        <div className="flex items-center gap-1.5">
          {colors.map((color) => (
            <button
              key={color.name}
              onClick={() => onColorChange(color)}
              className={cn(
                "w-6 h-6 rounded-full border-2 transition-transform hover:scale-110",
                activeColor.value === color.value
                  ? "border-primary scale-110"
                  : "border-transparent",
              )}
              style={{ backgroundColor: color.value }}
              title={color.name}
            />
          ))}
        </div>

        <div className="w-px h-4 bg-border-subtle" />

        {/* Stroke Widths */}
        <div className="flex items-center gap-1">
          {strokeWidths.map((sw) => (
            <button
              key={sw.label}
              onClick={() => onStrokeWidthChange(sw)}
              className={cn(
                "w-8 h-8 rounded-lg flex items-center justify-center text-[10px] font-bold transition-all",
                activeStrokeWidth.value === sw.value
                  ? "bg-canvas text-primary"
                  : "text-text-muted hover:bg-canvas/50",
              )}
            >
              {sw.label}
            </button>
          ))}
        </div>

        <div className="w-px h-4 bg-border-subtle" />

        {/* Stroke Styles */}
        <div className="flex items-center gap-1">
          {[
            { id: "solid", icon: LineSegments },
            { id: "dashed", icon: Selection },
            { id: "dotted", icon: DotsThreeOutline },
          ].map((style) => {
            const Icon = style.icon;
            const isActive = strokeStyle === style.id;
            return (
              <button
                key={style.id}
                onClick={() => onStrokeStyleChange(style.id as StrokeStyle)}
                className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center transition-all",
                  isActive
                    ? "bg-canvas text-primary"
                    : "text-text-muted hover:bg-canvas/50",
                )}
                title={`${style.id} stroke`}
              >
                <Icon size={18} weight={isActive ? "fill" : "bold"} />
              </button>
            );
          })}
        </div>
      </m.div>
    </div>
  );
}
