import { describe, expect, it } from 'vitest';
import { compileDeck, getBuiltinLayouts } from '../domain/index.js';
import { DEMO_DECK_SOURCES } from '../ui/demo-content.js';
import { resolvePresentationKeyAction } from './presentation-controller.js';

describe('Atalhos do Modo Apresentação em Tela Cheia (Spec 02 §1.3)', () => {
  it('avança slide com ArrowRight, ArrowDown, Space, l, j e PageDown', () => {
    for (const key of ['ArrowRight', 'ArrowDown', ' ', 'l', 'j', 'PageDown']) {
      expect(resolvePresentationKeyAction(key, 0, 3)).toEqual({ type: 'goto', index: 1 });
    }
    // Não passa além do último slide
    expect(resolvePresentationKeyAction('ArrowRight', 2, 3)).toEqual({ type: 'noop' });
  });

  it('retrocede slide com ArrowLeft, ArrowUp, h, k e PageUp', () => {
    for (const key of ['ArrowLeft', 'ArrowUp', 'h', 'k', 'PageUp']) {
      expect(resolvePresentationKeyAction(key, 2, 3)).toEqual({ type: 'goto', index: 1 });
    }
    // Não volta antes do primeiro slide
    expect(resolvePresentationKeyAction('h', 0, 3)).toEqual({ type: 'noop' });
  });

  it('suporta Home, End, saída (Escape / q) e ajuda (?)', () => {
    expect(resolvePresentationKeyAction('End', 0, 4)).toEqual({ type: 'goto', index: 3 });
    expect(resolvePresentationKeyAction('Home', 3, 4)).toEqual({ type: 'goto', index: 0 });
    expect(resolvePresentationKeyAction('Escape', 1, 4)).toEqual({ type: 'exit' });
    expect(resolvePresentationKeyAction('q', 1, 4)).toEqual({ type: 'exit' });
    expect(resolvePresentationKeyAction('?', 1, 4)).toEqual({ type: 'toggle-help' });
  });

  it('todos os decks de demonstração do estúdio compilam sem diagnósticos', () => {
    const layouts = getBuiltinLayouts();
    for (const [name, source] of Object.entries(DEMO_DECK_SOURCES)) {
      const doc = compileDeck(source, { layouts });
      expect(doc.diagnostics, `Diagnósticos inesperados em ${name}`).toEqual([]);
      expect(doc.slides.length).toBeGreaterThan(0);
    }
  });
});
