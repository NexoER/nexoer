/**
 * Estado imutável da pilha de histórico para desfazer/refazer.
 */
export interface HistoryState<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  readonly limit: number;
}

/**
 * Cria um histórico inicial com limite configurável de estados passados.
 */
export function createHistory<T>(initial: T, limit = 100): HistoryState<T> {
  const normalizedLimit =
    Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 100;
  return {
    past: [],
    present: initial,
    future: [],
    limit: normalizedLimit,
  };
}

/**
 * Registra um novo estado no histórico, descartando o ramo de redo anterior.
 */
export function pushHistory<T>(history: HistoryState<T>, next: T): HistoryState<T> {
  if (next === history.present) {
    return history;
  }

  const combinedPast = [...history.past, history.present];
  const past =
    combinedPast.length > history.limit
      ? combinedPast.slice(combinedPast.length - history.limit)
      : combinedPast;

  return {
    past,
    present: next,
    future: [],
    limit: history.limit,
  };
}

/**
 * Desfaz a última alteração, movendo o estado atual para a fila de refazer.
 */
export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.past.length === 0) {
    return history;
  }

  const previous = history.past[history.past.length - 1]!;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    limit: history.limit,
  };
}

/**
 * Refaz a última alteração desfeita.
 */
export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.future.length === 0) {
    return history;
  }

  const [next, ...remainingFuture] = history.future;
  const combinedPast = [...history.past, history.present];
  const past =
    combinedPast.length > history.limit
      ? combinedPast.slice(combinedPast.length - history.limit)
      : combinedPast;
  return {
    past,
    present: next!,
    future: remainingFuture,
    limit: history.limit,
  };
}

export function canUndo<T>(history: HistoryState<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: HistoryState<T>): boolean {
  return history.future.length > 0;
}
