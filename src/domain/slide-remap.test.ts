import { describe, expect, it } from 'vitest';
import {
  applySlideLayoutChange,
  compileDeck,
  getBuiltinLayouts,
  remapSlideBodyToLayout,
} from './index.js';

describe('slide-remap — Remapeamento orgânico Layout <-> Conteúdo (Spec 01 §1.3)', () => {
  const layouts = getBuiltinLayouts();

  it('converte slide de default.mdl para painel_ia.mdl promovendo # título para :: t e corpo para :: a', () => {
    const rawSlide = [
      ':: layout default.mdl',
      '# Título Principal',
      '',
      '- Ponto 1',
      '- Ponto 2',
      '',
      ':: notes',
      'Nota do apresentador preservada.',
    ].join('\n');

    const target = layouts['painel_ia.mdl']!;
    const result = remapSlideBodyToLayout(rawSlide, target);

    expect(result.slideBody).toContain(':: layout painel_ia.mdl');
    expect(result.slideBody).toContain(':: t\n# Título Principal');
    expect(result.slideBody).toContain(':: a\n- Ponto 1\n- Ponto 2');
    expect(result.slideBody).toContain(':: notes\nNota do apresentador preservada.');
    expect(result.remappedBlocks).toBeGreaterThanOrEqual(2);
    expect(result.mergedOverflow).toBe(false);
  });

  it('nunca perde conteúdo ao reduzir de 3 colunas (etapas) para 2 colunas (duas-colunas)', () => {
    const rawSlide = [
      ':: layout etapas.mdl',
      ':: t',
      '# Plano Trimestral',
      ':: a',
      'Fase 1: Descoberta',
      ':: b',
      'Fase 2: Construção',
      ':: c',
      'Fase 3: Lançamento',
    ].join('\n');

    const target = layouts['duas-colunas.mdl']!;
    const result = remapSlideBodyToLayout(rawSlide, target);

    expect(result.mergedOverflow).toBe(true);
    expect(result.slideBody).toContain('Fase 1: Descoberta');
    expect(result.slideBody).toContain('Fase 2: Construção');
    expect(result.slideBody).toContain('Fase 3: Lançamento');

    const compiled = compileDeck(`---\ndefault_layout: default.mdl\n---\n\n${result.slideBody}`, {
      layouts,
    });
    expect(compiled.diagnostics.filter((d) => d.code === 'ORPHAN_BLOCK')).toHaveLength(0);
  });

  it('direciona bloco Mermaid para :: m ao migrar de painel_ia.mdl para diagrama.mdl', () => {
    const rawSlide = [
      ':: layout painel_ia.mdl',
      ':: t',
      '# Arquitetura',
      ':: a',
      'Resumo da arquitetura',
      ':: b',
      '```mermaid',
      'flowchart LR',
      '  A["Inicio"] --> B["Fim"]',
      '```',
    ].join('\n');

    const target = layouts['diagrama.mdl']!;
    const result = remapSlideBodyToLayout(rawSlide, target);

    expect(result.slideBody).toContain(':: layout diagrama.mdl');
    expect(result.slideBody).toContain(':: t\n# Arquitetura');
    expect(result.slideBody).toContain(':: m\n');
    expect(result.slideBody).toContain('flowchart LR');
    expect(result.slideBody).toContain('Resumo da arquitetura');
  });

  it('reúne todas as seções em :: default ao trocar para default.mdl', () => {
    const rawSlide = [
      ':: layout capa.mdl',
      ':: t',
      '# Capa do Deck',
      ':: s',
      'Subtítulo explicativo',
    ].join('\n');

    const target = layouts['default.mdl']!;
    const result = remapSlideBodyToLayout(rawSlide, target);

    expect(result.slideBody).toContain(':: layout default.mdl');
    expect(result.slideBody).toContain(':: default');
    expect(result.slideBody).toContain('# Capa do Deck');
    expect(result.slideBody).toContain('Subtítulo explicativo');
  });

  it('aplica troca de layout apenas no slide selecionado sem alterar os demais e com 0 ORPHAN_BLOCK', () => {
    const mdx = [
      '---',
      'title: Deck Multi-slide',
      'default_layout: capa.mdl',
      '---',
      '',
      ':: layout capa.mdl',
      ':: t',
      '# Slide 1',
      ':: s',
      'Subtítulo 1',
      '',
      '---',
      '',
      ':: layout etapas.mdl',
      ':: t',
      '# Slide 2',
      ':: a',
      'Col A',
      ':: b',
      'Col B',
      ':: c',
      'Col C',
    ].join('\n');

    const changed = applySlideLayoutChange(mdx, 1, layouts['titulo-conteudo.mdl']!);
    const compiled = compileDeck(changed.mdx, { layouts });

    expect(compiled.slides).toHaveLength(2);
    expect(compiled.slides[0]?.layoutRef).toBe('capa.mdl');
    expect(compiled.slides[1]?.layoutRef).toBe('titulo-conteudo.mdl');
    expect(compiled.diagnostics.filter((d) => d.code === 'ORPHAN_BLOCK')).toHaveLength(0);
    expect(changed.mdx).toContain('Col A');
    expect(changed.mdx).toContain('Col B');
    expect(changed.mdx).toContain('Col C');
  });
});
