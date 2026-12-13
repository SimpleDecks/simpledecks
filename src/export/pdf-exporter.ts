import type { DeckDocument, LsdLayout } from '../domain/index.js';
import { getVirtualSlideDimensions, renderSlideToElement } from '../render/index.js';

export interface PrintWindowLike {
  print(): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
}

export interface PrintPdfOptions {
  readonly deck: DeckDocument;
  readonly layouts: Readonly<Record<string, LsdLayout>>;
  readonly fallbackLayout: LsdLayout;
  readonly doc?: Document;
  readonly win?: PrintWindowLike;
}

export async function printDeckToPdf(options: PrintPdfOptions): Promise<void> {
  const doc = options.doc ?? document;
  const win = options.win ?? window;
  const { deck, layouts, fallbackLayout } = options;

  const existing = doc.getElementById('sd-print-root');
  if (existing) {
    existing.remove();
  }

  const dims = getVirtualSlideDimensions(deck.meta.aspectRatio);
  const printRoot = doc.createElement('div');
  printRoot.id = 'sd-print-root';
  printRoot.className = 'sd-print-root';

  const mermaidPromises: Promise<void>[] = [];

  for (const slide of deck.slides) {
    const page = doc.createElement('div');
    page.className = 'sd-print-page';
    if (deck.meta.aspectRatio === '4:3') page.classList.add('sd-print-page--standard');
    page.style.width = `${dims.width}px`;
    page.style.height = `${dims.height}px`;

    const layout = layouts[slide.layoutRef] ?? fallbackLayout;
    const hasMermaid = Object.values(slide.blocks).some((list) =>
      list.some((b) => b.type === 'mermaid'),
    );

    if (hasMermaid) {
      let resolveSlide!: () => void;
      const done = new Promise<void>((resolve) => {
        resolveSlide = resolve;
      });
      mermaidPromises.push(done);

      const canvas = renderSlideToElement({
        slide,
        layout,
        meta: deck.meta,
        doc,
        onMermaidSettled: () => resolveSlide(),
      });
      page.append(canvas);
    } else {
      const canvas = renderSlideToElement({
        slide,
        layout,
        meta: deck.meta,
        doc,
      });
      page.append(canvas);
    }

    printRoot.append(page);
  }

  doc.body.append(printRoot);

  if (mermaidPromises.length > 0) {
    await Promise.race([
      Promise.allSettled(mermaidPromises),
      new Promise<void>((resolve) => setTimeout(resolve, 4000)),
    ]);
  }

  const cleanup = (): void => {
    printRoot.remove();
    win.removeEventListener('afterprint', cleanup);
  };

  win.addEventListener('afterprint', cleanup);
  win.print();

  // Fallback de limpeza caso o ambiente não emita afterprint
  setTimeout(() => {
    if (doc.body.contains(printRoot)) {
      cleanup();
    }
  }, 60_000);
}
