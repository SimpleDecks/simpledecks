// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { compileDeck, getBuiltinLayouts, parseLsd } from '../domain/index.js';
import { LAYOUT_CATALOG } from '../domain/layout-catalog.js';
import { createDeckInFolder, createDefaultWorkspaceSnapshot } from '../storage/workspace-ops.js';
import { createLayoutPicker } from './layout-picker.js';

describe('Catálogo editorial no fluxo de criação', () => {
  it('preenche os blocos de todos os layouts catalogados com um exemplo compilável', () => {
    const layouts = getBuiltinLayouts();
    const workspace = createDefaultWorkspaceSnapshot();
    expect(Object.keys(LAYOUT_CATALOG)).toHaveLength(13);
    for (const [name, layout] of Object.entries(layouts)) {
      const next = createDeckInFolder(workspace, 'proj-demo', 'exemplo', 'Meu título', name);
      const deck = compileDeck(next.deckSources[next.selectedDeck] ?? '');
      expect(deck.diagnostics, name).toEqual([]);
      expect(deck.slides[0]?.layoutRef).toBe(name);
      const used = Object.entries(deck.slides[0]?.blocks ?? {}).filter(([, nodes]) => nodes.length);
      expect(used.map(([id]) => id).sort()).toEqual(Object.keys(layout.quadrilaterals).sort());
      expect(next.deckSources[next.selectedDeck]).toContain('Meu título');
    }
  });

  it('atualiza miniatura, finalidade e exemplo e respeita grades personalizadas', () => {
    const workspace = createDefaultWorkspaceSnapshot();
    const sources = { ...workspace.layoutSources, 'capa.mdl': '[ altered ]' };
    const layouts = { ...getBuiltinLayouts(), 'capa.mdl': parseLsd('[ altered ]', 'capa.mdl') };
    const { field, select } = createLayoutPicker('test', 'Layout', 'decisao.mdl', 'en',
      sources, layouts, compileDeck('# Deck').meta);
    expect(select.selectedOptions[0]?.textContent).toBe('Decision request');
    expect(field.querySelector('p')?.textContent).toContain('due date');
    expect(field.querySelectorAll('.sd-layout-preview-quad')).toHaveLength(4);
    expect(field.querySelector('pre')?.textContent).toContain(':: c');
    select.value = 'capa.mdl';
    select.dispatchEvent(new Event('change'));
    expect(field.querySelector('details')?.hidden).toBe(true);
    expect(field.querySelector('.sd-layout-preview-id')?.textContent).toContain('altered');
    const next = createDeckInFolder({ ...workspace, layoutSources: sources }, 'proj-demo',
      'custom', 'Minha capa', 'capa.mdl');
    expect(compileDeck(next.deckSources[next.selectedDeck] ?? '', { layouts }).diagnostics).toEqual([]);
  });
});
