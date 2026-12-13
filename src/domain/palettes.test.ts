import { describe, expect, it } from 'vitest';
import {
  applyPaletteToLayout,
  compileDeck,
  DECK_PALETTES,
  getBuiltinLayouts,
  setDeckPaletteInMdx,
} from './index.js';

describe('palettes — Paletas de cores desacopladas dos arquivos .mdl (Spec 01 §1.1)', () => {
  const layouts = getBuiltinLayouts();

  it('parseia palette no frontmatter quando presente e omite quando ausente (retrocompatível)', () => {
    const withoutPalette = compileDeck('---\ntitle: Sem Paleta\n---\n# Slide 1', { layouts });
    expect('palette' in withoutPalette.meta).toBe(false);

    const withPalette = compileDeck(
      '---\ntitle: Com Paleta\npalette: azul-camadas\n---\n# Slide 1',
      { layouts },
    );
    expect(withPalette.meta.palette).toBe('azul-camadas');
  });

  it('aplica azul-camadas sobre painel_ia.mdl preservando geometria e trocando cores para camadas de azul com letras brancas', () => {
    const base = layouts['painel_ia.mdl']!;
    const themed = applyPaletteToLayout(base, 'azul-camadas');

    expect(themed.numCols).toBe(base.numCols);
    expect(themed.numRows).toBe(base.numRows);
    expect(themed.defaultStyle.bgcolor).toBe('#0a1a33');
    expect(themed.defaultStyle.fontcolor).toBe('#ffffff');
    expect(themed.quadrilaterals['t']?.tokenStyles.h1?.fontcolor).toBe('#ffffff');
    expect(themed.quadrilaterals['a']?.style.bgcolor).toBe('#12294d');
    expect(themed.quadrilaterals['b']?.style.bgcolor).toBe('#16345f');
  });

  it('setDeckPaletteInMdx grava, troca e remove palette sincronizando theme dark/light', () => {
    const baseMdx = '---\ntitle: Demo\ndefault_layout: capa.mdl\ntheme: dark\n---\n\n:: t\n# Oi\n';

    const blue = setDeckPaletteInMdx(baseMdx, 'azul-camadas');
    expect(blue).toContain('palette: azul-camadas');
    expect(blue).toContain('theme: dark');

    const light = setDeckPaletteInMdx(blue, 'claro-editorial');
    expect(light).toContain('palette: claro-editorial');
    expect(light).toContain('theme: light');

    const cleared = setDeckPaletteInMdx(light, null);
    expect(cleared).not.toContain('palette:');
    expect(DECK_PALETTES.length).toBeGreaterThanOrEqual(5);
  });
});
