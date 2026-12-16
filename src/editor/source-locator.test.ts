import { describe, expect, it } from 'vitest';
import { locateMdlQuadRange, locateMdxBlockRange } from './source-locator.js';

const SAMPLE_MDX = `---
title: Arquitetura SimpleDecks
default_layout: painel_ia.mdl
aspect_ratio: 16:9
theme: dark
---

:: layout capa.mdl
:: t
# Título Principal

:: s
Subtítulo da apresentação

:: notes
Nota interna com :: t falso

---

:: layout duas-colunas.mdl
:: t
## Comparativo Técnico

:: c1
- Item A
\`\`\`md
---
:: c2 falso dentro de cerca
\`\`\`

:: c2
- Item B
- Item C
`;

const SAMPLE_MDL = `[ t | t | t | t ]
[ c1 | c1 | c2 | c2 ]
[ c1 | c1 | c2 | c2 ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
t.bgcolor="#262421"
t.h1.fontcolor="#d4962a"
t.h1.fontsize="56"
c1.padding="24,32,24,32"
`;

describe('Localizador Click-to-Source para .mdx e .mdl (Spec 04)', () => {
  it('localiza bloco exato no slide 0 e slide 1 ignorando notas e cercas de código', () => {
    const titleSlide0 = locateMdxBlockRange(SAMPLE_MDX, 0, 't');
    expect(titleSlide0.found).toBe(true);
    expect(titleSlide0.startLine).toBe(9);
    expect(titleSlide0.endLine).toBe(10);
    expect(SAMPLE_MDX.slice(titleSlide0.startOffset, titleSlide0.endOffset)).toBe(
      ':: t\n# Título Principal',
    );

    const subSlide0 = locateMdxBlockRange(SAMPLE_MDX, 0, 's');
    expect(subSlide0.found).toBe(true);
    expect(subSlide0.startLine).toBe(12);
    expect(subSlide0.endLine).toBe(13);

    // No slide 1, cerca de código com `---` e `:: c2` não quebra a divisão nem rouba o bloco real
    const c1Slide1 = locateMdxBlockRange(SAMPLE_MDX, 1, 'c1');
    expect(c1Slide1.found).toBe(true);
    expect(SAMPLE_MDX.slice(c1Slide1.startOffset, c1Slide1.endOffset)).toContain(':: c2 falso dentro de cerca');

    const c2Slide1 = locateMdxBlockRange(SAMPLE_MDX, 1, 'c2');
    expect(c2Slide1.found).toBe(true);
    expect(SAMPLE_MDX.slice(c2Slide1.startOffset, c2Slide1.endOffset)).toBe(
      ':: c2\n- Item B\n- Item C',
    );
  });

  it('retorna fallback contextual no início do slide quando a região clicada não foi declarada no .mdx', () => {
    const missing = locateMdxBlockRange(SAMPLE_MDX, 0, 'rodape');
    expect(missing.found).toBe(false);
    expect(missing.startLine).toBe(8);
    expect(missing.matchedLines).toEqual([8]);
  });

  it('localiza bloco default implícito em slides sem diretiva ::', () => {
    const plainMdx = '---\ntitle: Simples\n---\n\n# Olá mundo\nTexto corrido';
    const match = locateMdxBlockRange(plainMdx, 0, 'default');
    expect(match.found).toBe(true);
    expect(match.startLine).toBe(5);
    expect(match.endLine).toBe(6);
  });

  it('localiza regras de estilo e linhas da matriz LSD no arquivo .mdl para a região clicada', () => {
    const tMatch = locateMdlQuadRange(SAMPLE_MDL, 't');
    expect(tMatch.found).toBe(true);
    // Seleção foca nas regras t.* (linhas 7–9), mas matchedLines inclui também a linha 1 da matriz!
    expect(tMatch.startLine).toBe(7);
    expect(tMatch.endLine).toBe(9);
    expect(tMatch.matchedLines).toEqual([1, 7, 8, 9]);
    expect(SAMPLE_MDL.slice(tMatch.startOffset, tMatch.endOffset)).toContain('t.h1.fontcolor="#d4962a"');

    // Região `c2` não tem regras próprias, então destaca e seleciona suas linhas na matriz LSD (2 e 3)
    const c2Match = locateMdlQuadRange(SAMPLE_MDL, 'c2');
    expect(c2Match.found).toBe(true);
    expect(c2Match.startLine).toBe(2);
    expect(c2Match.endLine).toBe(3);
    expect(c2Match.matchedLines).toEqual([2, 3]);

    // Região inexistente cai graciosamente em default.* com found=false
    const fallback = locateMdlQuadRange(SAMPLE_MDL, 'inexistente');
    expect(fallback.found).toBe(false);
    expect(fallback.startLine).toBe(5);
    expect(fallback.endLine).toBe(6);
  });

  it('normaliza CRLF (\\r\\n) para offsets 1:1 com textarea.value tanto em .mdx quanto em .mdl', () => {
    const crlfMdx = SAMPLE_MDX.replace(/\n/g, '\r\n');
    const lfMdx = SAMPLE_MDX;
    const matchCrlf = locateMdxBlockRange(crlfMdx, 1, 'c2');
    const matchLf = locateMdxBlockRange(lfMdx, 1, 'c2');

    expect(matchCrlf).toEqual(matchLf);
    expect(lfMdx.slice(matchCrlf.startOffset, matchCrlf.endOffset)).toBe(
      ':: c2\n- Item B\n- Item C',
    );

    const crlfMdl = SAMPLE_MDL.replace(/\n/g, '\r\n');
    const matchMdlCrlf = locateMdlQuadRange(crlfMdl, 't');
    const matchMdlLf = locateMdlQuadRange(SAMPLE_MDL, 't');
    expect(matchMdlCrlf).toEqual(matchMdlLf);
    expect(SAMPLE_MDL.slice(matchMdlCrlf.startOffset, matchMdlCrlf.endOffset)).toBe(
      't.bgcolor="#262421"\nt.h1.fontcolor="#d4962a"\nt.h1.fontsize="56"',
    );
  });

  it('seleciona bloco :: completo com linhas em branco internas sem capturar linhas acima nem cortar o fim', () => {
    const mdxWithInnerBlanks = [
      '---',
      'title: Teste',
      '---',
      '',
      '<!-- comentario antes do slide -->',
      ':: t',
      '# Título',
      '',
      ':: a',
      'Primeiro parágrafo do bloco a.',
      '',
      '- Item 1',
      '- Item 2',
      '',
      'Parágrafo final do bloco a.',
      '',
      ':: b',
      'Bloco b',
    ].join('\n');

    const matchA = locateMdxBlockRange(mdxWithInnerBlanks, 0, 'a');
    expect(matchA.found).toBe(true);
    expect(matchA.startLine).toBe(9);
    expect(matchA.endLine).toBe(15);
    expect(mdxWithInnerBlanks.slice(matchA.startOffset, matchA.endOffset)).toBe(
      ':: a\nPrimeiro parágrafo do bloco a.\n\n- Item 1\n- Item 2\n\nParágrafo final do bloco a.',
    );

    // Comentário HTML isolado antes de :: t não cria bloco default falso
    const matchDefault = locateMdxBlockRange(mdxWithInnerBlanks, 0, 'default');
    expect(matchDefault.found).toBe(false);
  });

  it('evita invadir linhas de outro bloco quando o mesmo bloco reaparece no .mdx ou no .mdl', () => {
    const splitMdx = [
      ':: a',
      'Parte 1 de A',
      '',
      ':: b',
      'Conteúdo de B',
      '',
      ':: a',
      'Parte 2 de A',
    ].join('\n');

    const matchA = locateMdxBlockRange(splitMdx, 0, 'a');
    expect(matchA.found).toBe(true);
    expect(matchA.matchedLines).toEqual([1, 2, 7, 8]);
    // Seleção foca no primeiro trecho contíguo de A sem selecionar B
    expect(splitMdx.slice(matchA.startOffset, matchA.endOffset)).toBe(':: a\nParte 1 de A');

    const interleavedMdl = [
      '[ a | b ]',
      'default.bgcolor="#161512"',
      'a.bgcolor="#262421"',
      'b.bgcolor="#302e2b"',
      'a.h1.fontcolor="#d4962a"',
    ].join('\n');

    const matchMdlA = locateMdlQuadRange(interleavedMdl, 'a');
    expect(matchMdlA.found).toBe(true);
    expect(matchMdlA.matchedLines).toEqual([1, 3, 5]);
    expect(interleavedMdl.slice(matchMdlA.startOffset, matchMdlA.endOffset)).toBe(
      'a.bgcolor="#262421"',
    );
  });
});
