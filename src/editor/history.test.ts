import { describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history.js';

describe('Pilha de Undo / Redo do Editor (Spec 03 / Spec 04)', () => {
  it('permite empilhar, desfazer e refazer estados preservando integridade', () => {
    let h = createHistory('v1');
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);

    h = pushHistory(h, 'v2');
    h = pushHistory(h, 'v3');
    expect(h.present).toBe('v3');
    expect(canUndo(h)).toBe(true);

    h = undoHistory(h);
    expect(h.present).toBe('v2');
    expect(canRedo(h)).toBe(true);

    h = undoHistory(h);
    expect(h.present).toBe('v1');
    expect(canUndo(h)).toBe(false);

    h = redoHistory(h);
    expect(h.present).toBe('v2');
  });

  it('limpa o futuro ao editar após Undo e ignora edições idênticas', () => {
    let h = pushHistory(pushHistory(createHistory('a'), 'b'), 'c');
    h = undoHistory(h);
    expect(canRedo(h)).toBe(true);

    h = pushHistory(h, 'b'); // idêntica
    expect(canRedo(h)).toBe(true);

    h = pushHistory(h, 'd');
    expect(h.present).toBe('d');
    expect(canRedo(h)).toBe(false);
  });

  it('respeita profundidade máxima da pilha de Undo', () => {
    let h = createHistory('0');
    for (let i = 1; i <= 5; i += 1) {
      h = pushHistory(h, String(i), 3);
    }
    expect(h.past).toEqual(['2', '3', '4']);
    expect(h.present).toBe('5');
  });
});
