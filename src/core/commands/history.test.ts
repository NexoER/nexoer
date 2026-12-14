import { describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history.ts';

describe('history', () => {
  it('cria histórico inicial sem ações pendentes de undo ou redo', () => {
    const history = createHistory('v0');
    expect(history.present).toBe('v0');
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
    expect(undoHistory(history)).toBe(history);
    expect(redoHistory(history)).toBe(history);
  });

  it('empilha estados, desfaz e refaz na ordem certa', () => {
    let history = createHistory('v0');
    history = pushHistory(history, 'v1');
    history = pushHistory(history, 'v2');

    expect(history.present).toBe('v2');
    expect(canUndo(history)).toBe(true);
    expect(canRedo(history)).toBe(false);

    history = undoHistory(history);
    expect(history.present).toBe('v1');
    expect(canUndo(history)).toBe(true);
    expect(canRedo(history)).toBe(true);

    history = undoHistory(history);
    expect(history.present).toBe('v0');
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(true);

    history = redoHistory(history);
    expect(history.present).toBe('v1');
  });

  it('descarta o ramo de redo após novo push e ignora estado idêntico', () => {
    let history = createHistory('v0');
    history = pushHistory(history, 'v1');
    history = pushHistory(history, 'v2');
    history = undoHistory(history);

    expect(pushHistory(history, 'v1')).toBe(history);

    history = pushHistory(history, 'v3');
    expect(history.present).toBe('v3');
    expect(canRedo(history)).toBe(false);
    expect(history.past).toEqual(['v0', 'v1']);
  });

  it('respeita o limite máximo de estados armazenados no passado', () => {
    let history = createHistory('v0', 2);
    history = pushHistory(history, 'v1');
    history = pushHistory(history, 'v2');
    history = pushHistory(history, 'v3');

    expect(history.past).toEqual(['v1', 'v2']);
    expect(history.present).toBe('v3');

    const nanLimit = createHistory('v0', Number.NaN);
    expect(nanLimit.limit).toBe(100);
  });
});
