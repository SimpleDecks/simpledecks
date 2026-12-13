import { describe, expect, it } from 'vitest';
import {
  compileDeck,
  evaluateDeckFit,
  evaluateSlideFit,
  getBuiltinLayouts,
  parseLsd,
} from './index.js';

describe('slide-fit — Estimador determinístico de encaixe Texto <-> Espaço <-> Layout (Spec 01 §2.4)', () => {
  const layouts = getBuiltinLayouts();

  it('aprova slide equilibrado sem reportar overflow', () => {
    const mdx = [
      '---',
      'title: Slide Equilibrado',
      'default_layout: painel_ia.mdl',
      '---',
      ':: t',
      '# Título claro e direto',
      ':: a',
      '- Primeiro ponto objetivo',
      '- Segundo ponto objetivo',
      '- Terceiro ponto objetivo',
      ':: b',
      '> Destaque conciso de apoio',
    ].join('\n');

    const doc = compileDeck(mdx, { layouts });
    const report = evaluateDeckFit(doc, layouts);
    expect(report.overflowCount).toBe(0);
    expect(report.issues).toEqual([]);
  });

  it('detecta overflow quando texto longo extrapola faixa baixa ou coluna estreita e sugere ajuste', () => {
    const tightLayout = parseLsd(
      [
        '[ t | t | t | t ]',
        '[ t | t | t | t ]',
        '[ a | a | a | a ]',
        '[ a | a | a | a ]',
        'default.padding="26,44,26,44"',
      ].join('\n'),
      'conteudo-apertado.mdl',
    );

    const longBullets = Array.from(
      { length: 10 },
      (_, idx) =>
        `- Item ${idx + 1}: descrição extensa com múltiplos detalhes técnicos, datas históricas e comentários que deveriam ir para as notas do apresentador.`,
    ).join('\n');

    const mdx = [
      '---',
      'title: Slide Estourando',
      'default_layout: conteudo-apertado.mdl',
      '---',
      ':: t',
      '# Título que ocupa metade da tela',
      ':: a',
      longBullets,
    ].join('\n');

    const map = { ...layouts, 'conteudo-apertado.mdl': tightLayout };
    const doc = compileDeck(mdx, { layouts: map, includeBuiltins: false });
    const issues = evaluateSlideFit(doc.slides[0]!, tightLayout, '16:9');

    expect(issues.length).toBeGreaterThan(0);
    const overflow = issues.find((i) => i.quadId === 'a');
    expect(overflow?.status).toBe('overflow');
    expect(overflow?.occupancyRatio).toBeGreaterThan(1.15);
    expect(overflow?.suggestion).toContain('título "t"');
    expect(overflow?.suggestion).toContain(':: notes');
  });
});
