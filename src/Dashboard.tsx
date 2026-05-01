import { useQuery, useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { 
  X, 
  Plus, 
  Trash, 
  PencilSimple, 
  Check, 
  Calendar,
  ImageSquare,
  FolderOpen
} from "@phosphor-icons/react";
import { m, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { toast } from "sonner";

interface DashboardProps {
  onClose: () => void;
  onSelect: (id: string) => void;
  currentId: string | null;
}

const DEFAULT_PREFERENCES = {
  showGrid: true,
  gridSize: 24,
  snapToGrid: false,
  defaultFont: "sans",
  defaultStrokeStyle: "solid",
  backgroundPattern: "dots",
  autoSave: true,
  theme: "dark",
} as const;

export function Dashboard({ onClose, onSelect, currentId }: DashboardProps) {
  const drawings = useQuery(api.drawings.getDrawings);
  const createDrawing = useMutation(api.drawings.createDrawing);
  const deleteDrawing = useMutation(api.drawings.deleteDrawing);
  const [isCreating, setIsCreating] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleCreate = async () => {
    setIsCreating(true);
    try {
      const id = await createDrawing({
        name: "New Drawing",
        preferences: DEFAULT_PREFERENCES,
      });
      onSelect(id);
      toast.success("Created new drawing");
    } catch (err) {
      toast.error("Failed to create drawing");
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: Id<"drawings">) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this drawing?")) return;
    try {
      await deleteDrawing({ id });
      toast.success("Deleted drawing");
      if (currentId === id) {
        onSelect("local"); // Fallback to local
      }
    } catch (err) {
      toast.error("Failed to delete drawing");
    }
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center z-50 p-4">
      <m.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
      />
      <m.div
        initial={{ scale: 0.9, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.9, opacity: 0, y: 20 }}
        className="relative w-full max-w-4xl max-h-[80vh] bg-surface rounded-3xl shadow-2xl border border-border-subtle overflow-hidden flex flex-col"
      >
        <div className="p-6 border-b border-border-subtle flex items-center justify-between bg-canvas/30">
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <FolderOpen size={24} weight="fill" className="text-primary" />
              My Drawings
            </h2>
            <p className="text-text-muted text-xs mt-1">Manage your cloud-synced projects</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleCreate}
              disabled={isCreating}
              className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white rounded-xl hover:bg-primary-hover transition-all text-sm font-bold shadow-sm disabled:opacity-50"
            >
              <Plus size={18} weight="bold" />
              <span>New Drawing</span>
            </button>
            <button 
              onClick={onClose}
              className="p-2 text-text-muted hover:text-text-main hover:bg-canvas rounded-xl transition-all"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {!drawings ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {["skeleton-1", "skeleton-2", "skeleton-3"].map((id) => (
                <div key={id} className="h-40 rounded-2xl bg-canvas/50 animate-pulse border border-border-subtle" />
              ))}
            </div>
          ) : drawings.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-16 h-16 rounded-2xl bg-canvas flex items-center justify-center text-text-muted mb-4 border border-border-subtle">
                <ImageSquare size={32} />
              </div>
              <h3 className="font-bold text-lg">No cloud drawings yet</h3>
              <p className="text-text-muted text-sm max-w-xs mt-1">Create your first project to sync it across devices.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <div 
                role="button"
                tabIndex={0}
                onClick={() => onSelect("local")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect("local");
                  }
                }}
                className={`group relative h-40 rounded-2xl border-2 transition-all cursor-pointer overflow-hidden flex flex-col p-4 ${
                  currentId === "local" 
                    ? 'border-primary bg-primary/5 shadow-md' 
                    : 'border-border-subtle bg-canvas/30 hover:border-primary/50 hover:bg-canvas/50'
                }`}
              >
                <div className="flex-1 flex items-center justify-center text-text-muted group-hover:text-primary transition-colors">
                  <PencilSimple size={40} weight="thin" />
                </div>
                <div>
                  <h4 className="font-bold text-sm truncate">Local Drawing</h4>
                  <p className="text-[10px] text-text-muted flex items-center gap-1 mt-1">
                    <Calendar size={12} /> Offline Storage
                  </p>
                </div>
                {currentId === "local" && (
                  <div className="absolute top-3 right-3 w-6 h-6 bg-primary text-white rounded-full flex items-center justify-center shadow-sm">
                    <Check size={14} weight="bold" />
                  </div>
                )}
              </div>

              {drawings.map((drawing) => (
                <div 
                  key={drawing._id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(drawing._id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(drawing._id);
                    }
                  }}
                  className={`group relative h-40 rounded-2xl border-2 transition-all cursor-pointer overflow-hidden flex flex-col p-4 ${
                    currentId === drawing._id 
                      ? 'border-primary bg-primary/5 shadow-md' 
                      : 'border-border-subtle bg-canvas/30 hover:border-primary/50 hover:bg-canvas/50'
                  }`}
                >
                  <div className="flex-1 flex items-center justify-center text-text-muted group-hover:text-primary transition-colors">
                    <ImageSquare size={40} weight="thin" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm truncate">{drawing.name}</h4>
                    <p className="text-[10px] text-text-muted flex items-center gap-1 mt-1" suppressHydrationWarning>
                      <Calendar size={12} /> {mounted ? new Date(drawing._creationTime).toLocaleDateString() : ""}
                    </p>
                  </div>
                  
                  <button
                    onClick={(e) => handleDelete(e, drawing._id)}
                    className="absolute top-3 right-3 p-1.5 bg-surface text-text-muted hover:text-red-500 rounded-lg shadow-sm opacity-0 group-hover:opacity-100 transition-all border border-border-subtle"
                  >
                    <Trash size={14} weight="bold" />
                  </button>

                  {currentId === drawing._id && (
                    <div className="absolute top-3 right-3 w-6 h-6 bg-primary text-white rounded-full flex items-center justify-center shadow-sm group-hover:hidden">
                      <Check size={14} weight="bold" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </m.div>
    </div>
  );
}
