// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { compileDeck, getBuiltinLayouts } from '../domain/index.js';
import { printDeckToPdf } from './pdf-exporter.js';

describe('Exportação PDF 16:9 via @media print (Spec 02 §2.2)', () => {
  it('monta 1 página por slide no #sd-print-root, dispara window.print() e limpa após afterprint', async () => {
    const layouts = getBuiltinLayouts();
    const fallbackLayout = layouts['default.mdl'];
    expect(fallbackLayout).toBeDefined();
    if (!fallbackLayout) {
      return;
    }

    const deck = compileDeck('# Slide 1\n\n---\n\n# Slide 2', { layouts });
    const printMock = vi.fn(() => {
      const pages = document.querySelectorAll('#sd-print-root .sd-print-page');
      expect(pages.length).toBe(2);
    });

    await printDeckToPdf({
      deck,
      layouts,
      fallbackLayout,
      doc: document,
      win: {
        print: printMock,
        addEventListener: window.addEventListener.bind(window),
        removeEventListener: window.removeEventListener.bind(window),
      },
    });

    expect(printMock).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('afterprint'));
    expect(document.getElementById('sd-print-root')).toBeNull();
  });
});

it.each(['16:9', '4:3'])('imprime os três slides orçamentários em %s', async (ratio) => {
  const { EDITORIAL_DECKS } = await import('../ui/editorial-decks.js');
  const source = EDITORIAL_DECKS['modelos-prontos/revisao-orcamentaria.mdx'] ?? '';
  const deck = compileDeck(source.replace('16:9', ratio));
  const layouts = getBuiltinLayouts();
  const fallbackLayout = layouts['default.mdl'];
  if (!fallbackLayout) throw new Error('Layout padrão ausente');
  await printDeckToPdf({ deck, layouts, fallbackLayout, win: {
    print() {
      const pages = document.querySelectorAll<HTMLElement>('.sd-print-page');
      expect(pages).toHaveLength(3);
      expect(pages[0]?.style.width).toBe(ratio === '4:3' ? '1440px' : '1920px');
      expect(pages[0]?.classList.contains('sd-print-page--standard')).toBe(ratio === '4:3');
      expect(pages[0]?.querySelector('table')?.textContent).toContain('+12');
      expect(pages[1]?.querySelector('[data-quad-id="b"]')?.textContent).toContain('R$ 3 mil');
      expect(pages[2]?.textContent).toContain('5 de abril');
    },
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
  } });
  window.dispatchEvent(new Event('afterprint'));
});
