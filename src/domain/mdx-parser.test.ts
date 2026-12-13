import { describe, expect, it } from 'vitest';
import { compileDeck } from './mdx-parser.js';

describe('Parser .mdx v2, GFM, Mermaid e diagnósticos (Spec 01 §1 / ADR-002)', () => {
  it('resolve hierarquia de layout: slide_override > deck_default > fallback', () => {
    const mdx = `---
title: Hierarquia
default_layout: painel_ia.mdl
---

:: layout capa.mdl
:: t
# Slide 1

---

:: t
# Slide 2 (usa default_layout)

---

:: template diagrama.mdl
:: m
\`\`\`mermaid
graph TD
  A --> B
\`\`\`
`;
    const doc = compileDeck(mdx);

    expect(doc.diagnostics).toEqual([]);
    expect(doc.slides).toHaveLength(3);
    expect(doc.slides[0]).toMatchObject({
      layoutRef: 'capa.mdl',
      layoutSource: 'slide_override',
    });
    expect(doc.slides[1]).toMatchObject({
      layoutRef: 'painel_ia.mdl',
      layoutSource: 'deck_default',
    });
    expect(doc.slides[2]).toMatchObject({
      layoutRef: 'diagrama.mdl',
      layoutSource: 'slide_override',
    });
  });

  it('aceita decks legados sem frontmatter usando fallback default.mdl', () => {
    const legacy = `# Título Legado

Conteúdo sem diretiva vai para o bloco default.

---

Segundo slide legado.`;
    const doc = compileDeck(legacy);

    expect(doc.diagnostics).toEqual([]);
    expect(doc.meta.defaultLayout).toBe('default.mdl');
    expect(doc.slides).toHaveLength(2);
    expect(doc.slides[0]?.layoutSource).toBe('fallback');
    expect(doc.slides[0]?.blocks['default']).toHaveLength(2);
  });

  it('não divide slides quando --- aparece dentro de bloco de código cercado', () => {
    const mdx = `# Slide Único

\`\`\`yaml
---
chave: valor
---
\`\`\`

Texto após o bloco.`;
    const doc = compileDeck(mdx);

    expect(doc.slides).toHaveLength(1);
    expect(doc.slides[0]?.blocks['default']).toHaveLength(3);
    expect(doc.slides[0]?.blocks['default']?.[1]).toEqual({
      type: 'code',
      language: 'yaml',
      source: '---\nchave: valor\n---',
    });
  });

  it('distingue blocos mermaid de blocos de código comuns e preserva source bruto', () => {
    const mdx = `\`\`\`mermaid
sequenceDiagram
  Usuario->>Studio: Editar MDX
\`\`\`

\`\`\`ts
const x = 42;
\`\`\``;
    const doc = compileDeck(mdx);
    const blocks = doc.slides[0]?.blocks['default'] ?? [];

    expect(blocks[0]).toEqual({
      type: 'mermaid',
      source: 'sequenceDiagram\n  Usuario->>Studio: Editar MDX',
    });
    expect(blocks[1]).toEqual({
      type: 'code',
      language: 'ts',
      source: 'const x = 42;',
    });
  });

  it('suporta estilos inline completos, listas ordenadas/aninhadas e imagens seguras', () => {
    const mdx = `Texto com ***forte-italico***, ~~riscado~~ e [site](https://example.org).

1. Primeiro
   - Detalhe A
2. Segundo

![Diagrama](assets/fluxo.png)`;
    const doc = compileDeck(mdx);
    const blocks = doc.slides[0]?.blocks['default'] ?? [];

    expect(doc.diagnostics).toEqual([]);
    expect(blocks[0]).toEqual({
      type: 'paragraph',
      spans: [
        { text: 'Texto com ', marks: [] },
        { text: 'forte-italico', marks: ['bold', 'italic'] },
        { text: ', ', marks: [] },
        { text: 'riscado', marks: ['strikethrough'] },
        { text: ' e ', marks: [] },
        { text: 'site', marks: [], href: 'https://example.org' },
        { text: '.', marks: [] },
      ],
    });
    expect(blocks[1]).toMatchObject({
      type: 'list',
      ordered: true,
      start: 1,
    });
    expect(blocks[2]).toEqual({
      type: 'image',
      alt: 'Diagrama',
      src: 'assets/fluxo.png',
    });
  });

  it('suporta links com parênteses balanceados em URLs seguras', () => {
    const doc = compileDeck('Veja [Markdown](https://en.wikipedia.org/wiki/Markdown_(markup)).');
    expect(doc.diagnostics).toEqual([]);
    expect(doc.slides[0]?.blocks['default']?.[0]).toEqual({
      type: 'paragraph',
      spans: [
        { text: 'Veja ', marks: [] },
        {
          text: 'Markdown',
          marks: [],
          href: 'https://en.wikipedia.org/wiki/Markdown_(markup)',
        },
        { text: '.', marks: [] },
      ],
    });
  });

  it('emite diagnósticos MISSING_LAYOUT, ORPHAN_BLOCK e UNSAFE_URL com linha e slideIndex', () => {
    const mdx = `---
title: Teste Erros
default_layout: inexistente.mdl
---

[clique](javascript:alert(1))

![xss](data:text/html,<script>alert(1)</script>)

---

:: layout capa.mdl
:: z
Bloco inexistente em capa.mdl`;
    const doc = compileDeck(mdx);

    expect(doc.diagnostics.some((d) => d.code === 'MISSING_LAYOUT' && d.slideIndex === 0)).toBe(
      true,
    );
    expect(
      doc.diagnostics.filter((d) => d.code === 'UNSAFE_URL' && d.slideIndex === 0),
    ).toHaveLength(2);
    expect(doc.diagnostics).toContainEqual(
      expect.objectContaining({
        severity: 'warning',
        code: 'ORPHAN_BLOCK',
        slideIndex: 1,
      }),
    );

    // Garante que o link malicioso não recebeu href no AST
    const firstBlock = doc.slides[0]?.blocks['default']?.[0];
    expect(firstBlock).toEqual({
      type: 'paragraph',
      spans: [{ text: 'clique', marks: [] }],
    });
  });

  it('ignora comentários <!-- ... --> antes de diretivas e aceita listas YAML no frontmatter sem gerar ORPHAN_BLOCK', () => {
    const mdx = `---
title: Deck Gerado por LLM
default_layout: capa.mdl
tags:
  - ia
  - slides
---

<!-- Slide 1: Capa -->
:: t
# **Capa Limpa**

:: s
Sem bloco default órfão
`;
    const doc = compileDeck(mdx);
    expect(doc.diagnostics).toEqual([]);
    expect(doc.meta.title).toBe('Deck Gerado por LLM');
    expect(doc.meta.defaultLayout).toBe('capa.mdl');
    expect(Object.keys(doc.slides[0]?.blocks ?? {}).sort()).toEqual(['s', 't']);
  });
});
