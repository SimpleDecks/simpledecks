// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { compileDeck, getBuiltinLayouts } from '../domain/index.js';
import {
  getVirtualSlideDimensions,
  renderLayoutPreviewToElement,
  renderSlideToElement,
} from './slide-renderer.js';

describe('Renderizador LSD -> CSS Grid 1:1 e Markdown DOM seguro (Spec 02 §1)', () => {
  it('calcula dimensões virtuais 1920x1080 (16:9) e 1440x1080 (4:3)', () => {
    expect(getVirtualSlideDimensions('16:9')).toEqual({ width: 1920, height: 1080 });
    expect(getVirtualSlideDimensions('4:3')).toEqual({ width: 1440, height: 1080 });
  });

  it('traduz grade LSD 1:1 para CSS Grid e renderiza Markdown completo sem innerHTML', () => {
    const mdx = `---
title: Teste Render
default_layout: painel_ia.mdl
---

:: t
# **Título Principal**

:: a
Parágrafo com *ênfase*, ~~riscado~~, \`inline\` e [link](https://example.org).

- Item 1
  - Subitem 1.1

> Nota destacada

| Col A | Col B |
| :--- | ---: |
| 1 | 2 |

\`\`\`ts
const ok = true;
\`\`\`

![Fluxo](assets/fluxo.png)
`;
    const layouts = getBuiltinLayouts();
    const doc = compileDeck(mdx, { layouts });
    const slide = doc.slides[0];
    const layout = layouts['painel_ia.mdl'];

    expect(slide).toBeDefined();
    expect(layout).toBeDefined();
    if (!slide || !layout) {
      return;
    }

    const canvas = renderSlideToElement({
      slide,
      layout,
      meta: doc.meta,
      doc: document,
    });

    expect(canvas.style.width).toBe('1920px');
    expect(canvas.style.height).toBe('1080px');
    expect(canvas.style.gridTemplateColumns).toBe('repeat(6, minmax(0, 1fr))');
    expect(canvas.style.gridTemplateRows).toBe('repeat(4, minmax(0, 1fr))');

    const quadT = canvas.querySelector('[data-quad-id="t"]') as HTMLElement | null;
    expect(quadT?.style.gridColumn).toBe('1 / 7');
    expect(quadT?.style.gridRow).toBe('1 / 2');
    expect(quadT?.querySelector('h1 strong')?.textContent).toBe('Título Principal');

    const quadA = canvas.querySelector('[data-quad-id="a"]') as HTMLElement | null;
    expect(quadA?.style.gridColumn).toBe('1 / 4');
    expect(quadA?.style.gridRow).toBe('2 / 5');
    expect(quadA?.querySelector('em')?.textContent).toBe('ênfase');
    expect(quadA?.querySelector('del')?.textContent).toBe('riscado');
    expect(quadA?.querySelector('a')?.getAttribute('href')).toBe('https://example.org');
    expect(quadA?.querySelector('ul ul li')?.textContent).toBe('Subitem 1.1');
    expect(quadA?.querySelector('blockquote p')?.textContent).toBe('Nota destacada');
    expect(quadA?.querySelector('table tbody td')?.textContent).toBe('1');
    expect(quadA?.querySelector('pre code')?.textContent).toBe('const ok = true;');
    expect(quadA?.querySelector('img')?.getAttribute('alt')).toBe('Fluxo');
  });

  it('renderiza Mermaid sanitizando SVG e exibe erro discreto sem quebrar o slide', async () => {
    const mdx = `---
default_layout: painel_ia.mdl
---

:: a
\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`

:: b
\`\`\`mermaid
sintaxe invalida %%%
\`\`\`
`;
    const layouts = getBuiltinLayouts();
    const doc = compileDeck(mdx, { layouts });
    const slide = doc.slides[0];
    const layout = layouts['painel_ia.mdl'];
    expect(slide).toBeDefined();
    expect(layout).toBeDefined();
    if (!slide || !layout) {
      return;
    }

    let settledResolve: (() => void) | null = null;
    const settled = new Promise<void>((resolve) => {
      settledResolve = resolve;
    });

    const canvas = renderSlideToElement({
      slide,
      layout,
      meta: doc.meta,
      doc: document,
      mermaidCompiler: async (source) => {
        if (source.includes('invalida')) {
          throw new Error('Syntax error in line 1');
        }
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 480" style="max-width: 320px;"><script>alert(1)</script><text>OK</text></svg>';
      },
      onMermaidSettled: () => settledResolve?.(),
    });

    await settled;

    const quadA = canvas.querySelector('[data-quad-id="a"]');
    const svgEl = quadA?.querySelector('svg') as SVGSVGElement | null;
    expect(svgEl?.querySelector('text')?.textContent).toBe('OK');
    expect(svgEl?.querySelector('script')).toBeNull();
    expect(svgEl?.style.maxWidth).toBe('');
    expect(svgEl?.getAttribute('width')).toBe('100%');
    expect(svgEl?.getAttribute('height')).toBe('100%');

    const quadB = canvas.querySelector('[data-quad-id="b"]');
    expect(quadB?.querySelector('.sd-mermaid-error')?.textContent).toContain(
      'Syntax error in line 1',
    );
  });

  it('gera preview visual de grade LSD (.mdl) com todos os quadriláteros', () => {
    const layouts = getBuiltinLayouts();
    const layout = layouts['duas-colunas.mdl'];
    expect(layout).toBeDefined();
    if (!layout) {
      return;
    }

    const preview = renderLayoutPreviewToElement(
      layout,
      {
        title: 'Preview',
        author: null,
        defaultLayout: 'duas-colunas.mdl',
        aspectRatio: '16:9',
        theme: 'dark',
      },
      document,
    );

    const labels = Array.from(preview.querySelectorAll('.sd-layout-preview-id')).map(
      (el) => el.textContent,
    );
    expect(labels).toEqual([':: t', ':: a', ':: b']);

    // Quando a apresentação usa uma paleta desacoplada, a mini-prévia reflete as cores reais dela
    const themedPreview = renderLayoutPreviewToElement(
      layout,
      {
        title: 'Preview Azul',
        author: null,
        defaultLayout: 'duas-colunas.mdl',
        aspectRatio: '16:9',
        theme: 'dark',
        palette: 'azul-camadas',
      },
      document,
    );
    expect(themedPreview.style.backgroundColor).toMatch(/#0a1a33|rgb\(10,\s*26,\s*51\)/i);
  });

  it('aplica paleta desacoplada (azul-camadas) no palco mesmo usando layout neutro painel_ia.mdl', () => {
    const mdx = `---
title: Teste Paleta Azul
default_layout: painel_ia.mdl
palette: azul-camadas
---

:: t
# Paleta Azul

:: a
Bloco A

:: b
Bloco B
`;
    const layouts = getBuiltinLayouts();
    const doc = compileDeck(mdx, { layouts });
    const slide = doc.slides[0]!;
    const layout = layouts['painel_ia.mdl']!;

    const canvas = renderSlideToElement({
      slide,
      layout,
      meta: doc.meta,
      doc: document,
    });

    expect(canvas.style.backgroundColor).toMatch(/#0a1a33|rgb\(10,\s*26,\s*51\)/i);
    expect(canvas.style.color).toMatch(/#ffffff|rgb\(255,\s*255,\s*255\)/i);
    const quadA = canvas.querySelector('[data-quad-id="a"]') as HTMLElement | null;
    expect(quadA?.style.backgroundColor).toMatch(/#12294d|rgb\(18,\s*41,\s*77\)/i);
  });

  it('aplica default.bgimage no canvas inteiro 1920x1080 sem repetir nos quadriláteros', async () => {
    const { parseLsd } = await import('../domain/index.js');
    const bgLayout = parseLsd(
      [
        '[ t | t ]',
        '[ a | b ]',
        'default.bgcolor="#0b3d2e"',
        'default.bgimage="assets/campo.jpg"',
      ].join('\n'),
      'campo.mdl',
    );
    expect(bgLayout.diagnostics).toEqual([]);
    const doc = compileDeck('---\ndefault_layout: campo.mdl\n---\n:: t\n# Capa\n:: a\nA\n:: b\nB', {
      layouts: { 'campo.mdl': bgLayout },
      includeBuiltins: false,
    });
    const canvas = renderSlideToElement({
      slide: doc.slides[0]!,
      layout: bgLayout,
      meta: doc.meta,
      doc: document,
    });
    expect(canvas.style.backgroundImage).toContain('/api/assets/campo.jpg');
    expect(canvas.style.backgroundSize).toBe('cover');
    const quadA = canvas.querySelector('[data-quad-id="a"]') as HTMLElement | null;
    expect(quadA?.style.backgroundImage ?? '').toBe('');
  });
});
