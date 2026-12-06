import { Shape } from "./types";

/**
 * Work needed to turn the current canvas into a history snapshot.
 *
 * Shapes are immutable and unchanged shapes keep their object identity, so an
 * identity check is enough: undo only writes what actually differs instead of
 * rewriting the whole drawing.
 */
export function planRestore(
  current: readonly Shape[],
  target: readonly Shape[],
): { save: Shape[]; remove: string[] } {
  const currentById = new Map(current.map((s) => [s.id, s]));
  const targetIds = new Set(target.map((s) => s.id));
  return {
    save: target.filter((s) => currentById.get(s.id) !== s),
    remove: current.filter((s) => !targetIds.has(s.id)).map((s) => s.id),
  };
}
