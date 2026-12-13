export interface UndoHistoryState {
  readonly past: readonly string[];
  readonly present: string;
  readonly future: readonly string[];
}

const DEFAULT_MAX_HISTORY = 100;

export function createHistory(initialValue: string): UndoHistoryState {
  return {
    past: [],
    present: initialValue,
    future: [],
  };
}

export function pushHistory(
  state: UndoHistoryState,
  nextValue: string,
  maxDepth = DEFAULT_MAX_HISTORY,
): UndoHistoryState {
  if (nextValue === state.present) {
    return state;
  }
  const nextPast = [...state.past, state.present];
  const trimmedPast =
    nextPast.length > maxDepth ? nextPast.slice(nextPast.length - maxDepth) : nextPast;
  return {
    past: trimmedPast,
    present: nextValue,
    future: [],
  };
}

export function undoHistory(state: UndoHistoryState): UndoHistoryState {
  if (state.past.length === 0) {
    return state;
  }
  const previous = state.past[state.past.length - 1];
  if (previous === undefined) {
    return state;
  }
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoHistory(state: UndoHistoryState): UndoHistoryState {
  if (state.future.length === 0) {
    return state;
  }
  const next = state.future[0];
  if (next === undefined) {
    return state;
  }
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}

export function canUndo(state: UndoHistoryState): boolean {
  return state.past.length > 0;
}

export function canRedo(state: UndoHistoryState): boolean {
  return state.future.length > 0;
}
