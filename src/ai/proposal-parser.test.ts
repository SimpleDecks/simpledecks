import { describe, expect, it } from 'vitest';
import { getBuiltinLayouts } from '../domain/index.js';
import {
  applySlideUpdate,
  computeLineDiffSummary,
  extractAndValidateAIProposals,
} from './proposal-parser.js';

describe('Parser e Validador de Propostas da IA (Spec 03 §3.2)', () => {
  it('atualiza apenas o slide selecionado preservando frontmatter e os demais slides', () => {
    const deck = `---
title: Meu Deck
default_layout: painel_ia.mdl
---

:: t
# Slide 1

---

:: t
# Slide 2 Antigo

---

:: t
# Slide 3`;

    const updated = applySlideUpdate(deck, 1, ':: t\n# Slide 2 Atualizado');
    expect(updated).toContain('default_layout: painel_ia.mdl');
    expect(updated).toContain('# Slide 1');
    expect(updated).toContain('# Slide 2 Atualizado');
    expect(updated).not.toContain('# Slide 2 Antigo');
    expect(updated).toContain('# Slide 3');
  });

  it('valida proposta de layout LSD inválido (formato em L) sinalizando hasErrors=true', () => {
    const response = `Sugestão de layout:

\`\`\`simpledeck-action:propose_layout:quebrado.mdl
[ a | a | b ]
[ a | b | b ]
\`\`\``;

    const parsed = extractAndValidateAIProposals(response, {
      currentDeckMdx: '# Base',
      activeSlideIndex: 0,
      layouts: getBuiltinLayouts(),
    });

    expect(parsed.proposals).toHaveLength(1);
    expect(parsed.proposals[0]?.action).toBe('propose_layout');
    expect(parsed.proposals[0]?.targetName).toBe('quebrado.mdl');
    expect(parsed.proposals[0]?.hasErrors).toBe(true);
  });

  it('calcula resumo de diff de linhas adicionadas/removidas', () => {
    const diff = computeLineDiffSummary('a\nb\nc', 'a\nx\ny\nc');
    expect(diff).toEqual({ added: 2, removed: 1, unchanged: 2 });
  });

  it('reconhece e valida ação create_deck com nome de arquivo alvo', () => {
    const response = `Criei uma nova apresentação:

\`\`\`simpledeck-action:create_deck:deepseek-visao.mdx
---
title: DeepSeek Visão
default_layout: capa.mdl
---

:: t
# **DeepSeek**

:: s
Subtítulo válido
\`\`\``;

    const parsed = extractAndValidateAIProposals(response, {
      currentDeckMdx: '# Atual',
      activeSlideIndex: 0,
      layouts: getBuiltinLayouts(),
    });

    expect(parsed.proposals).toHaveLength(1);
    expect(parsed.proposals[0]).toMatchObject({
      action: 'create_deck',
      targetName: 'deepseek-visao.mdx',
      hasErrors: false,
      diagnostics: [],
    });
  });

  it('detecta automaticamente blocos ```mdx comuns gerados por LLMs e cercas com 4 crases contendo Mermaid', () => {
    const genericMdxResponse = `Aqui está sua apresentação:

\`\`\`mdx
---
title: Apresentação Automática
default_layout: painel_ia.mdl
---

:: t
# Slide 1

:: a
- Item A

:: b
\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`
\`\`\``;

    const parsedGeneric = extractAndValidateAIProposals(genericMdxResponse, {
      currentDeckMdx: '# Base',
      activeSlideIndex: 0,
      layouts: getBuiltinLayouts(),
    });
    expect(parsedGeneric.proposals).toHaveLength(1);
    expect(parsedGeneric.proposals[0]?.action).toBe('replace_deck');
    expect(parsedGeneric.proposals[0]?.hasErrors).toBe(false);

    const fourTicksResponse = `\`\`\`\`simpledeck-action:create_deck:demo-4.mdx
---
title: Quatro Crases
default_layout: diagrama.mdl
---

:: t
# Diagrama

:: m
\`\`\`mermaid
graph TD
  X --> Y
\`\`\`
\`\`\`\``;

    const parsedFour = extractAndValidateAIProposals(fourTicksResponse, {
      currentDeckMdx: '# Base',
      activeSlideIndex: 0,
      layouts: getBuiltinLayouts(),
    });
    expect(parsedFour.proposals).toHaveLength(1);
    expect(parsedFour.proposals[0]).toMatchObject({
      action: 'create_deck',
      targetName: 'demo-4.mdx',
      hasErrors: false,
    });
  });

  it('não quebra slides posteriores quando bloco de 3 crases traz Mermaid seguido de ``` extra', () => {
    const response = `\`\`\`simpledeck-action:create_deck:historia-ia.mdx
---
title: História da IA
default_layout: painel_ia.mdl
---

:: layout capa.mdl
:: t
# **História da IA**
:: s
De Turing aos LLMs

---

:: t
# Linha do Tempo
:: a
- 1956: Dartmouth
- 2017: Transformers
:: b
\`\`\`mermaid
flowchart LR
  A["1956 Dartmouth"] --> B["2017 Transformers"]
\`\`\`
\`\`\`

---

:: t
# Futuro da IA
:: a
- Agentes autônomos
:: b
\`\`\`mermaid
flowchart TD
  C["Hoje"] --> D["Amanhã"]
\`\`\`
\`\`\``;

    const parsed = extractAndValidateAIProposals(response, {
      currentDeckMdx: '# Base',
      activeSlideIndex: 0,
      layouts: getBuiltinLayouts(),
    });

    expect(parsed.proposals).toHaveLength(1);
    const proposal = parsed.proposals[0];
    expect(proposal?.hasErrors).toBe(false);
    expect(proposal?.diagnostics).toEqual([]);
    expect(proposal?.content).toContain('# Futuro da IA');
  });
});
