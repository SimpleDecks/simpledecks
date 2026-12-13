import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { compileDeck, getBuiltinLayouts, parseLsd, type LsdLayout } from '../domain/index.js';
import { computePptxBox, exportDeckToPptx } from './pptx-exporter.js';

// PNGs 1x1 válidos distintos (base64 sintético para teste determinístico sem canvas)
const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const SAMPLE_PNG_DATA_URL_ALT =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Exportação .pptx editável com grade LSD + Mermaid PNG (Spec 02 §2.1)', () => {
  it('calcula exatamente as coordenadas em polegadas (13.333 x 7.5 em 16:9)', () => {
    const layouts = getBuiltinLayouts();
    const painel = layouts['painel_ia.mdl'];
    expect(painel).toBeDefined();
    if (!painel) {
      return;
    }

    const quadA = painel.quadrilaterals['a'];
    const quadB = painel.quadrilaterals['b'];
    expect(quadA).toBeDefined();
    expect(quadB).toBeDefined();
    if (!quadA || !quadB) {
      return;
    }

    const boxA = computePptxBox(quadA, '16:9', painel.defaultStyle.padding);
    expect(boxA.x).toBeCloseTo(0, 3);
    expect(boxA.y).toBeCloseTo(7.5 * 0.25, 3);
    expect(boxA.w).toBeCloseTo(13.333 * 0.5, 3);
    expect(boxA.h).toBeCloseTo(7.5 * 0.75, 3);

    const boxB = computePptxBox(quadB, '16:9', painel.defaultStyle.padding);
    expect(boxB.x).toBeCloseTo(13.333 * 0.5, 3);
    expect(boxB.innerW).toBeLessThan(boxB.w);
  });

  it('gera arquivo .pptx OOXML válido com slides na ordem, tabela nativa, notas e PNG do Mermaid', async () => {
    const mdx = `---
title: Deck PPTX Teste
author: usuario-demo
default_layout: painel_ia.mdl
aspect_ratio: 16:9
theme: dark
---

:: layout capa.mdl
:: t
# **Capa Editável**

:: s
Subtítulo de validação

:: notes
Nota do apresentador no slide 1.

---

:: t
# Dados e Diagrama

:: a
- Ponto **forte**
  - Subponto

| Item | Valor |
| :--- | ---: |
| Alpha | 100 |

:: b
\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`
`;
    const layouts = getBuiltinLayouts();
    const fallbackLayout = layouts['default.mdl'];
    expect(fallbackLayout).toBeDefined();
    if (!fallbackLayout) {
      return;
    }

    const deck = compileDeck(mdx, { layouts });
    expect(deck.diagnostics).toEqual([]);

    const pptxBytes = await exportDeckToPptx({
      deck,
      layouts,
      fallbackLayout,
      mermaidRasterizer: async () => SAMPLE_PNG_DATA_URL,
    });

    // Assinatura ZIP/OOXML
    expect(pptxBytes[0]).toBe(0x50);
    expect(pptxBytes[1]).toBe(0x4b);

    const archive = await JSZip.loadAsync(pptxBytes);
    const slide1Xml = await archive.file('ppt/slides/slide1.xml')?.async('string');
    const slide2Xml = await archive.file('ppt/slides/slide2.xml')?.async('string');
    const notes1Xml = await archive.file('ppt/notesSlides/notesSlide1.xml')?.async('string');

    expect(slide1Xml).toBeDefined();
    expect(slide2Xml).toBeDefined();
    expect(slide1Xml).toContain('Capa Editável');
    expect(slide2Xml).toContain('Dados e Diagrama');
    expect(slide2Xml).toContain('<a:tbl>');
    expect(notes1Xml).toContain('Nota do apresentador no slide 1.');

    const mediaFiles = Object.keys(archive.files).filter((path) =>
      path.startsWith('ppt/media/image'),
    );
    expect(mediaFiles.length).toBeGreaterThanOrEqual(1);
  });

  it('embute default.bgimage e imagens Markdown assets/<arquivo> no .pptx via imageDataResolver', async () => {
    const mdx = `---
title: Deck Com Imagens
author: usuario-demo
default_layout: capa_foto.mdl
aspect_ratio: 16:9
theme: dark
---

:: t
# Seleção em Campo

:: s
![Foto histórica](assets/foto-historica.png)
`;
    const layouts: Record<string, LsdLayout> = {
      ...getBuiltinLayouts(),
      'capa_foto.mdl': parseLsd(
        ['[ t ]', '[ s ]', 'default.bgimage="assets/estadio.png"'].join('\n'),
        'capa_foto.mdl',
      ),
    };
    const fallbackLayout = layouts['default.mdl'];
    expect(fallbackLayout).toBeDefined();
    if (!fallbackLayout) {
      return;
    }

    const resolvedUrls: string[] = [];
    const deck = compileDeck(mdx, { layouts });
    expect(deck.diagnostics).toEqual([]);

    const pptxBytes = await exportDeckToPptx({
      deck,
      layouts,
      fallbackLayout,
      imageDataResolver: async (url) => {
        resolvedUrls.push(url);
        return url.includes('estadio') ? SAMPLE_PNG_DATA_URL : SAMPLE_PNG_DATA_URL_ALT;
      },
    });

    expect(resolvedUrls).toContain('assets/estadio.png');
    expect(resolvedUrls).toContain('assets/foto-historica.png');

    const archive = await JSZip.loadAsync(pptxBytes);
    const slide1Xml = await archive.file('ppt/slides/slide1.xml')?.async('string');
    expect(slide1Xml).toContain('<p:bg>');
    expect(slide1Xml).toContain('<p:pic>');
    const mediaFiles = Object.keys(archive.files).filter((path) =>
      path.startsWith('ppt/media/') && !path.endsWith('/'),
    );
    expect(mediaFiles.length).toBeGreaterThanOrEqual(2);
  });
});

it('preserva tabela, encaminhamento e layouts portáveis do piloto orçamentário', async () => {
  const { EDITORIAL_DECKS } = await import('../ui/editorial-decks.js');
  const { BUILTIN_LAYOUT_SOURCES } = await import('../domain/index.js');
  const { exportSimpleDeckZip, importSimpleDeckZip } = await import('./zip-package.js');
  const deckSource = EDITORIAL_DECKS['modelos-prontos/revisao-orcamentaria.mdx'] ?? '';
  const restored = await importSimpleDeckZip(await exportSimpleDeckZip({
    name: 'orcamento', deckSource, layoutSources: BUILTIN_LAYOUT_SOURCES,
  }));
  const deck = compileDeck(restored.deckSource);
  expect(restored.deckSource).toBe(deckSource);
  expect(Object.keys(restored.layouts).sort()).toEqual(deck.slides.map((s) => s.layoutRef).sort());
  for (const [name, source] of Object.entries(restored.layouts)) {
    expect(source).toBe(BUILTIN_LAYOUT_SOURCES[name]);
  }
  const layouts = getBuiltinLayouts();
  const fallbackLayout = layouts['default.mdl'];
  if (!fallbackLayout) throw new Error('Layout padrão ausente');
  const archive = await JSZip.loadAsync(await exportDeckToPptx({ deck, layouts, fallbackLayout }));
  expect(Object.keys(archive.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))).toHaveLength(3);
  expect(await archive.file('ppt/slides/slide1.xml')?.async('string')).toContain('<a:tbl>');
  expect(await archive.file('ppt/slides/slide2.xml')?.async('string')).toContain('Efeito líquido');
  expect(await archive.file('ppt/slides/slide3.xml')?.async('string')).toContain('5 de abril');
});
