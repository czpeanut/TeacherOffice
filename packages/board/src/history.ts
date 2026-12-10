/**
 * 白板復原／重做堆疊（純函式，存整份 pages 快照；pages 為不可變更新，快照成本只有參照）。
 * 連續的拖曳、書寫在 coalesceMs 內只記一筆，避免一次拖曳產生數十筆復原。
 */
export interface UndoHistory<T> {
  past: T[];
  future: T[];
  lastAt: number;
}

export const HISTORY_LIMIT = 80;

export function createHistory<T>(): UndoHistory<T> {
  return { past: [], future: [], lastAt: -Infinity };
}

/** 在套用變更前呼叫：記下變更前的狀態 */
export function recordHistory<T>(
  history: UndoHistory<T>,
  before: T,
  now: number,
  coalesceMs = 400,
): UndoHistory<T> {
  if (now - history.lastAt < coalesceMs && history.past.length > 0) {
    return { ...history, future: [], lastAt: now };
  }
  const past = [...history.past, before];
  if (past.length > HISTORY_LIMIT) past.splice(0, past.length - HISTORY_LIMIT);
  return { past, future: [], lastAt: now };
}

export function undoHistory<T>(history: UndoHistory<T>, current: T): { history: UndoHistory<T>; value: T } | null {
  if (history.past.length === 0) return null;
  const value = history.past[history.past.length - 1];
  return {
    value,
    history: { past: history.past.slice(0, -1), future: [current, ...history.future], lastAt: -Infinity },
  };
}

export function redoHistory<T>(history: UndoHistory<T>, current: T): { history: UndoHistory<T>; value: T } | null {
  if (history.future.length === 0) return null;
  const [value, ...future] = history.future;
  return {
    value,
    history: { past: [...history.past, current], future, lastAt: -Infinity },
  };
}
