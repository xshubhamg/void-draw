import { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import {
  STICKER_CATEGORIES,
  loadStickerCategory,
  useStickerList,
  type StickerCategory,
  type StickerDef,
} from "../stickers/catalog";

interface StickerPickerProps {
  onClose: () => void;
  onPick: (def: StickerDef) => void;
}

/** The same artwork rules as trazo-stickers: layered colour paths, or one solid path. */
function StickerPreview({ def }: { def: StickerDef }) {
  return (
    <svg
      viewBox={def.viewBox}
      width={44}
      height={44}
      fill="none"
      aria-hidden="true"
    >
      {def.layers && def.layers.length > 0 ? (
        def.layers.map((layer, i) => (
          <path key={i} d={layer.d} fill={layer.fill} fillRule="evenodd" />
        ))
      ) : (
        <path d={def.d} fill={def.mixColor} fillRule="evenodd" />
      )}
    </svg>
  );
}

export function StickerPicker({ onClose, onPick }: StickerPickerProps) {
  const [category, setCategory] = useState<StickerCategory>("hearts");
  const [failed, setFailed] = useState(false);
  const stickers = useStickerList(category);

  useEffect(() => {
    setFailed(false);
    void loadStickerCategory(category).catch(() => setFailed(true));
  }, [category]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-border-subtle bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border-subtle p-5">
          <div>
            <h2 className="text-lg font-bold">Stickers</h2>
            <p className="text-xs text-text-muted">
              Hand-drawn stickers by Trazo. Click one to place it on the canvas.
            </p>
          </div>
          <button
            onClick={onClose}
            title="Close"
            className="rounded-xl p-2 text-text-muted transition-all hover:bg-canvas hover:text-text-main"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex gap-1 overflow-x-auto border-b border-border-subtle px-3 py-2 no-scrollbar">
          {STICKER_CATEGORIES.map((item) => (
            <button
              key={item.id}
              onClick={() => setCategory(item.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                category === item.id
                  ? "bg-primary text-white"
                  : "text-text-muted hover:bg-canvas hover:text-text-main"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {failed ? (
            <p className="py-10 text-center text-sm text-text-muted">
              Could not load stickers. Check your connection and try again.
            </p>
          ) : !stickers ? (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {Array.from({ length: 12 }, (_, i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-xl bg-canvas/50"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {stickers.map((def) => (
                <button
                  key={def.id}
                  onClick={() => onPick(def)}
                  title={def.name}
                  className="group flex flex-col items-center gap-1 rounded-xl border border-transparent p-2 transition-all hover:border-border-subtle hover:bg-canvas/60"
                >
                  <StickerPreview def={def} />
                  <span className="w-full truncate text-center text-[10px] text-text-muted group-hover:text-text-main">
                    {def.name}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
