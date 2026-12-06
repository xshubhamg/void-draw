import type { StickerDef } from "trazo-stickers/core";
import { getSticker } from "../stickers/catalog";
import type { StickerShape } from "./types";

interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Layer {
  path: Path2D;
  fill: string;
}

// Path strings are large (a sticker can be 40KB); parse each one once.
const layerCache = new Map<string, Layer[]>();
const viewBoxCache = new Map<string, ViewBox>();

function viewBoxFor(def: StickerDef): ViewBox {
  const cached = viewBoxCache.get(def.id);
  if (cached) return cached;

  const parts = def.viewBox
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const box: ViewBox =
    parts.length === 4 && parts.every(Number.isFinite)
      ? { x: parts[0], y: parts[1], width: parts[2], height: parts[3] }
      : { x: 0, y: 0, width: 256, height: 256 };
  viewBoxCache.set(def.id, box);
  return box;
}

function layersFor(def: StickerDef): Layer[] {
  const cached = layerCache.get(def.id);
  if (cached) return cached;

  // Same artwork rules as the trazo-stickers SVG components: use the colour
  // layers when present, otherwise one solid path.
  const layers =
    def.layers && def.layers.length > 0
      ? def.layers.map((layer) => ({
          path: new Path2D(layer.d),
          fill: layer.fill,
        }))
      : [{ path: new Path2D(def.d), fill: def.mixColor }];
  layerCache.set(def.id, layers);
  return layers;
}

/** Paint a sticker into its `size × size` box at `x, y`. */
export function renderSticker(
  ctx: CanvasRenderingContext2D,
  shape: StickerShape,
) {
  const def = getSticker(shape.stickerId);
  // The category chunk may still be loading; a repaint runs when it lands.
  if (!def) return;

  const box = viewBoxFor(def);
  if (!box.width || !box.height) return;

  ctx.save();
  ctx.translate(shape.x, shape.y);
  ctx.scale(shape.size / box.width, shape.size / box.height);
  ctx.translate(-box.x, -box.y);
  for (const layer of layersFor(def)) {
    ctx.fillStyle = layer.fill;
    ctx.fill(layer.path, "evenodd");
  }
  ctx.restore();
}
