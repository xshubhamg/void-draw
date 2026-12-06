import { Shape } from "./types";

export type CanvasState = {
  shapes: Shape[];
  history: Shape[][];
  historyIndex: number;
  selectedId: string | null;
};

export type CanvasAction =
  | { type: "SET_SHAPES"; shapes: Shape[] }
  | { type: "PUSH_HISTORY"; shapes: Shape[] }
  | { type: "ADD_SHAPES"; shapes: Shape[]; selectId?: string | null }
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "SELECT"; id: string | null }
  | { type: "DELETE_SELECTED" }
  | { type: "CLEAR" }
  | {
      type: "RESET";
      shapes?: Shape[];
      history?: Shape[][];
      historyIndex?: number;
    };

export const initialCanvasState: CanvasState = {
  shapes: [],
  history: [[]],
  historyIndex: 0,
  selectedId: null,
};

/** Undo depth. Keeps memory bounded on long sessions. */
export const MAX_HISTORY = 100;

/** Record a new snapshot, dropping the oldest entry once the cap is reached. */
function withSnapshot(state: CanvasState, shapes: Shape[]): CanvasState {
  const next = state.history.slice(0, state.historyIndex + 1);
  next.push(shapes);
  const history =
    next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
  return { ...state, shapes, history, historyIndex: history.length - 1 };
}

export function canvasReducer(
  state: CanvasState,
  action: CanvasAction,
): CanvasState {
  switch (action.type) {
    case "SET_SHAPES":
      return { ...state, shapes: action.shapes };
    case "PUSH_HISTORY":
      return withSnapshot(state, action.shapes);
    case "ADD_SHAPES": {
      if (action.shapes.length === 0) return state;
      const next = withSnapshot(state, [...state.shapes, ...action.shapes]);
      return {
        ...next,
        selectedId:
          action.selectId !== undefined ? action.selectId : state.selectedId,
      };
    }
    case "UNDO": {
      if (state.historyIndex > 0) {
        const newIndex = state.historyIndex - 1;
        return {
          ...state,
          historyIndex: newIndex,
          shapes: state.history[newIndex],
          selectedId: null,
        };
      }
      return state;
    }
    case "REDO": {
      if (state.historyIndex < state.history.length - 1) {
        const newIndex = state.historyIndex + 1;
        return {
          ...state,
          historyIndex: newIndex,
          shapes: state.history[newIndex],
          selectedId: null,
        };
      }
      return state;
    }
    case "SELECT":
      return { ...state, selectedId: action.id };
    case "DELETE_SELECTED": {
      if (!state.selectedId) return state;
      return {
        ...withSnapshot(
          state,
          state.shapes.filter((s) => s.id !== state.selectedId),
        ),
        selectedId: null,
      };
    }
    case "CLEAR":
      return { ...withSnapshot(state, []), selectedId: null };
    case "RESET":
      return {
        ...state,
        shapes: action.shapes ?? [],
        history: action.history ?? [[]],
        historyIndex: action.historyIndex ?? 0,
        selectedId: null,
      };
    default:
      return state;
  }
}
