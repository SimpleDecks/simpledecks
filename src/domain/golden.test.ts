import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileDeck, parseLsd, serializeDeckAst } from './index.js';

const GOLDEN_DIR = resolve(import.meta.dirname, '..', '..', 'fixtures', 'golden');

function readFixture(fileName: string): string {
  return readFileSync(join(GOLDEN_DIR, fileName), 'utf8');
}

describe('Golden Fixtures — Contrato AST v1 (Spec 07 para Python CLI)', () => {
  it('legacy-no-frontmatter.mdx produz exatamente o AST canônico esperado', () => {
    const mdx = readFixture('legacy-no-frontmatter.mdx');
    const expected = readFixture('legacy-no-frontmatter.expected.ast.json');

    const doc = compileDeck(mdx);
    expect(serializeDeckAst(doc)).toBe(expected);
  });

  it('full-v2-mermaid.mdx + layouts .mdl produz exatamente o AST canônico esperado', () => {
    const mdx = readFixture('full-v2-mermaid.mdx');
    const capa = parseLsd(readFixture('capa.mdl'), 'capa.mdl');
    const painel = parseLsd(readFixture('painel_ia.mdl'), 'painel_ia.mdl');
    const expected = readFixture('full-v2-mermaid.expected.ast.json');

    expect(capa.diagnostics).toEqual([]);
    expect(painel.diagnostics).toEqual([]);

    const doc = compileDeck(mdx, {
      layouts: {
        'capa.mdl': capa,
        'painel_ia.mdl': painel,
      },
    });
    expect(serializeDeckAst(doc)).toBe(expected);
  });
});
