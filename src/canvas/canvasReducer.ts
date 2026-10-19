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
  | { type: "RESET"; shapes?: Shape[]; history?: Shape[][]; historyIndex?: number };

export const initialCanvasState: CanvasState = {
  shapes: [],
  history: [[]],
  historyIndex: 0,
  selectedId: null,
};

export function canvasReducer(state: CanvasState, action: CanvasAction): CanvasState {
  switch (action.type) {
    case "SET_SHAPES":
      return { ...state, shapes: action.shapes };
    case "PUSH_HISTORY": {
      const nextHistory = state.history.slice(0, state.historyIndex + 1);
      nextHistory.push(action.shapes);
      return {
        ...state,
        shapes: action.shapes,
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
      };
    }
    case "ADD_SHAPES": {
      if (action.shapes.length === 0) return state;
      const nextShapes = [...state.shapes, ...action.shapes];
      const nextHistory = state.history.slice(0, state.historyIndex + 1);
      nextHistory.push(nextShapes);
      return {
        ...state,
        shapes: nextShapes,
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
        selectedId: action.selectId !== undefined ? action.selectId : state.selectedId,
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
      const newShapes = state.shapes.filter((s) => s.id !== state.selectedId);
      const nextHistory = state.history.slice(0, state.historyIndex + 1);
      nextHistory.push(newShapes);
      return {
        ...state,
        shapes: newShapes,
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
        selectedId: null,
      };
    }
    case "CLEAR": {
      const nextHistory = state.history.slice(0, state.historyIndex + 1);
      nextHistory.push([]);
      return {
        ...state,
        shapes: [],
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
        selectedId: null,
      };
    }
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
