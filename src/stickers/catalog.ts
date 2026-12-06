import { useSyncExternalStore } from "react";
import type {
  StickerCategory,
  StickerDef,
  StickerMeta,
} from "trazo-stickers/core";
import { findStickerMeta, trazoCatalogMeta } from "trazo-stickers/meta";

export type { StickerCategory, StickerDef, StickerMeta };

/** Display order for the picker tabs. */
export const STICKER_CATEGORIES: { id: StickerCategory; label: string }[] = [
  { id: "hearts", label: "Hearts" },
  { id: "cats", label: "Cats" },
  { id: "nature", label: "Nature" },
  { id: "ocean", label: "Ocean" },
  { id: "school", label: "School" },
  { id: "food", label: "Food" },
  { id: "arrows", label: "Arrows" },
  { id: "symbols", label: "Symbols" },
  { id: "games", label: "Games" },
  { id: "sports", label: "Sports" },
  { id: "music", label: "Music" },
  { id: "characters", label: "Characters" },
];

/**
 * Sticker artwork is ~1MB of path data in total, so each category is imported
 * on demand. The picker only ships the small metadata list up front.
 */
const loaders: Record<StickerCategory, () => Promise<readonly StickerDef[]>> = {
  arrows: () =>
    import("trazo-stickers/catalog/arrows").then((m) => m.arrowsStickers),
  cats: () => import("trazo-stickers/catalog/cats").then((m) => m.catsStickers),
  characters: () =>
    import("trazo-stickers/catalog/characters").then(
      (m) => m.charactersStickers,
    ),
  food: () => import("trazo-stickers/catalog/food").then((m) => m.foodStickers),
  games: () =>
    import("trazo-stickers/catalog/games").then((m) => m.gamesStickers),
  hearts: () =>
    import("trazo-stickers/catalog/hearts").then((m) => m.heartsStickers),
  music: () =>
    import("trazo-stickers/catalog/music").then((m) => m.musicStickers),
  nature: () =>
    import("trazo-stickers/catalog/nature").then((m) => m.natureStickers),
  ocean: () =>
    import("trazo-stickers/catalog/ocean").then((m) => m.oceanStickers),
  school: () =>
    import("trazo-stickers/catalog/school").then((m) => m.schoolStickers),
  sports: () =>
    import("trazo-stickers/catalog/sports").then((m) => m.sportsStickers),
  symbols: () =>
    import("trazo-stickers/catalog/symbols").then((m) => m.symbolsStickers),
};

const defsById = new Map<string, StickerDef>();
const listsByCategory = new Map<StickerCategory, readonly StickerDef[]>();
const inflight = new Map<StickerCategory, Promise<readonly StickerDef[]>>();
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version += 1;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Re-render consumers when a category finishes loading. */
export function useStickerCatalogVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}

export function getSticker(id: string): StickerDef | undefined {
  return defsById.get(id);
}

export function registerSticker(def: StickerDef) {
  if (!defsById.has(def.id)) {
    defsById.set(def.id, def);
    emit();
  }
}

export function getStickerList(
  category: StickerCategory,
): readonly StickerDef[] | undefined {
  return listsByCategory.get(category);
}

/**
 * The loaded stickers for a category, or undefined while its chunk loads.
 * Reading through the store (instead of calling getStickerList in a component)
 * keeps React Compiler from memoizing the value across loads.
 */
export function useStickerList(
  category: StickerCategory,
): readonly StickerDef[] | undefined {
  return useSyncExternalStore(
    subscribe,
    () => listsByCategory.get(category),
    () => undefined,
  );
}

export function loadStickerCategory(
  category: StickerCategory,
): Promise<readonly StickerDef[]> {
  const loaded = listsByCategory.get(category);
  if (loaded) return Promise.resolve(loaded);

  const pending = inflight.get(category);
  if (pending) return pending;

  const promise = loaders[category]()
    .then((defs) => {
      listsByCategory.set(category, defs);
      defs.forEach((def) => defsById.set(def.id, def));
      inflight.delete(category);
      emit();
      return defs;
    })
    .catch((err) => {
      inflight.delete(category);
      throw err;
    });

  inflight.set(category, promise);
  return promise;
}

/** Load whatever is needed to draw a saved sticker (used after loading a drawing). */
export async function ensureStickers(ids: readonly string[]) {
  const categories = new Set<StickerCategory>();
  for (const id of ids) {
    if (defsById.has(id)) continue;
    const meta = findStickerMeta(id);
    if (meta) categories.add(meta.category);
  }
  await Promise.all([...categories].map((c) => loadStickerCategory(c)));
}

export function stickerMetas(): readonly StickerMeta[] {
  return trazoCatalogMeta;
}
