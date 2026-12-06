import { describe, expect, test } from "bun:test";
import {
  canvasReducer,
  initialCanvasState,
  MAX_HISTORY,
  type CanvasState,
} from "./canvasReducer";
import { RectShape, Shape } from "./types";

function makeRect(id: string, x = 0, y = 0): RectShape {
  return {
    id,
    type: "rect",
    color: "#fff",
    strokeWidth: 2,
    strokeStyle: "solid",
    rotation: 0,
    x,
    y,
    width: 10,
    height: 10,
  };
}

const a = makeRect("a");
const b = makeRect("b", 20, 20);
const c = makeRect("c", 40, 40);

function push(state: CanvasState, shapes: Shape[]): CanvasState {
  return canvasReducer(state, { type: "PUSH_HISTORY", shapes });
}

describe("canvasReducer", () => {
  test("SELECT only changes the selection", () => {
    const next = canvasReducer(initialCanvasState, { type: "SELECT", id: "a" });
    expect(next.selectedId).toBe("a");
    expect(next.shapes).toBe(initialCanvasState.shapes);
    expect(next.history).toBe(initialCanvasState.history);
  });

  test("PUSH_HISTORY records a new snapshot and moves the index", () => {
    const next = push(initialCanvasState, [a]);
    expect(next.shapes).toEqual([a]);
    expect(next.history).toEqual([[], [a]]);
    expect(next.historyIndex).toBe(1);
  });

  test("UNDO and REDO walk the history stack", () => {
    let state = push(initialCanvasState, [a]);
    state = push(state, [a, b]);

    state = canvasReducer(state, { type: "UNDO" });
    expect(state.shapes).toEqual([a]);
    expect(state.selectedId).toBeNull();

    state = canvasReducer(state, { type: "UNDO" });
    expect(state.shapes).toEqual([]);

    state = canvasReducer(state, { type: "REDO" });
    expect(state.shapes).toEqual([a]);

    state = canvasReducer(state, { type: "REDO" });
    expect(state.shapes).toEqual([a, b]);
  });

  test("UNDO at the start and REDO at the end are no-ops", () => {
    const atStart = canvasReducer(initialCanvasState, { type: "UNDO" });
    expect(atStart).toBe(initialCanvasState);

    const atEnd = canvasReducer(push(initialCanvasState, [a]), {
      type: "REDO",
    });
    expect(atEnd.historyIndex).toBe(1);
  });

  test("a new push drops the redo branch", () => {
    let state = push(initialCanvasState, [a]);
    state = push(state, [a, b]);
    state = canvasReducer(state, { type: "UNDO" });
    expect(state.historyIndex).toBe(1);

    state = push(state, [a, c]);
    expect(state.history).toEqual([[], [a], [a, c]]);
    expect(state.historyIndex).toBe(2);

    // The stale [a, b] snapshot can no longer be redone to.
    const afterRedo = canvasReducer(state, { type: "REDO" });
    expect(afterRedo.shapes).toEqual([a, c]);
  });

  test("DELETE_SELECTED removes the shape and records history", () => {
    let state = push(initialCanvasState, [a, b]);
    state = canvasReducer(state, { type: "SELECT", id: "a" });
    state = canvasReducer(state, { type: "DELETE_SELECTED" });
    expect(state.shapes).toEqual([b]);
    expect(state.selectedId).toBeNull();
    expect(state.history.at(-1)).toEqual([b]);
  });

  test("DELETE_SELECTED with no selection is a no-op", () => {
    const state = push(initialCanvasState, [a]);
    expect(canvasReducer(state, { type: "DELETE_SELECTED" })).toBe(state);
  });

  test("CLEAR empties the canvas but keeps it undoable", () => {
    let state = push(initialCanvasState, [a, b]);
    state = canvasReducer(state, { type: "CLEAR" });
    expect(state.shapes).toEqual([]);

    state = canvasReducer(state, { type: "UNDO" });
    expect(state.shapes).toEqual([a, b]);
  });

  test("RESET replaces state and defaults the optional fields", () => {
    const seeded = push(initialCanvasState, [a, b]);
    const state = canvasReducer(seeded, { type: "RESET", shapes: [c] });
    expect(state.shapes).toEqual([c]);
    expect(state.history).toEqual([[]]);
    expect(state.historyIndex).toBe(0);
    expect(state.selectedId).toBeNull();
  });

  test("ADD_SHAPES appends, records history, and can select the new shape", () => {
    let state = push(initialCanvasState, [a]);
    state = canvasReducer(state, {
      type: "ADD_SHAPES",
      shapes: [b, c],
      selectId: "c",
    });
    expect(state.shapes).toEqual([a, b, c]);
    expect(state.selectedId).toBe("c");
    expect(state.history.at(-1)).toEqual([a, b, c]);
    expect(state.historyIndex).toBe(state.history.length - 1);
  });

  test("ADD_SHAPES keeps the current selection when selectId is omitted", () => {
    let state = push(initialCanvasState, [a]);
    state = canvasReducer(state, { type: "SELECT", id: "a" });
    state = canvasReducer(state, { type: "ADD_SHAPES", shapes: [b] });
    expect(state.shapes).toEqual([a, b]);
    expect(state.selectedId).toBe("a");
  });

  test("ADD_SHAPES with no shapes is a no-op", () => {
    const state = push(initialCanvasState, [a]);
    expect(canvasReducer(state, { type: "ADD_SHAPES", shapes: [] })).toBe(
      state,
    );
  });

  test("ADD_SHAPES is undoable", () => {
    let state = push(initialCanvasState, [a]);
    state = canvasReducer(state, {
      type: "ADD_SHAPES",
      shapes: [b],
      selectId: "b",
    });
    state = canvasReducer(state, { type: "UNDO" });
    expect(state.shapes).toEqual([a]);
  });

  test("history is capped so a long session stays bounded", () => {
    let state = initialCanvasState;
    const count = MAX_HISTORY + 20;
    for (let i = 0; i < count; i++) state = push(state, [makeRect(`s${i}`)]);

    expect(state.history.length).toBe(MAX_HISTORY);
    expect(state.historyIndex).toBe(MAX_HISTORY - 1);

    const undone = canvasReducer(state, { type: "UNDO" });
    expect(undone.shapes).toEqual([makeRect(`s${count - 2}`)]);
  });

  test("unknown actions return the same state", () => {
    const action = { type: "NOPE" } as unknown as Parameters<
      typeof canvasReducer
    >[1];
    expect(canvasReducer(initialCanvasState, action)).toBe(initialCanvasState);
  });
});
