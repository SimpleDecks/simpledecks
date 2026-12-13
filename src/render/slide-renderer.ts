import {
  applyPaletteToLayout,
  type AspectRatio,
  type BlockNode,
  type DeckMeta,
  type InlineSpan,
  type ListBlockNode,
  type LsdFontEffect,
  type LsdHAlign,
  type LsdLayout,
  type LsdStyle,
  type LsdTokenName,
  type LsdVAlign,
  type SlideNode,
} from '../domain/index.js';
import {
  renderMermaidToSvg,
  type RawMermaidCompiler,
} from './mermaid-renderer.js';

export interface VirtualSlideDimensions {
  readonly width: number;
  readonly height: number;
}

export function getVirtualSlideDimensions(aspectRatio: AspectRatio): VirtualSlideDimensions {
  if (aspectRatio === '4:3') {
    return { width: 1440, height: 1080 };
  }
  return { width: 1920, height: 1080 };
}

export interface RenderSlideOptions {
  readonly slide: SlideNode;
  readonly layout: LsdLayout;
  readonly meta: DeckMeta;
  readonly doc?: Document;
  readonly mermaidCompiler?: RawMermaidCompiler;
  readonly onMermaidSettled?: () => void;
}

function mergeStyle(base: LsdStyle | undefined, override: LsdStyle | undefined): LsdStyle {
  return {
    ...(base ?? {}),
    ...(override ?? {}),
  };
}

function mapHAlignToFlex(align: LsdHAlign | undefined): string {
  switch (align) {
    case 'center':
      return 'center';
    case 'right':
      return 'flex-end';
    case 'left':
    default:
      return 'flex-start';
  }
}

function mapVAlignToFlex(align: LsdVAlign | undefined): string {
  switch (align) {
    case 'center':
      return 'center';
    case 'bottom':
      return 'flex-end';
    case 'top':
    default:
      return 'flex-start';
  }
}

function applyFontEffect(el: HTMLElement, effect: LsdFontEffect | undefined): void {
  switch (effect) {
    case 'bold':
      el.style.fontWeight = '700';
      break;
    case 'italic':
      el.style.fontStyle = 'italic';
      break;
    case 'underline':
      el.style.textDecoration = 'underline';
      break;
    case 'subscript':
      el.style.verticalAlign = 'sub';
      break;
    case 'superscript':
      el.style.verticalAlign = 'super';
      break;
    case 'normal':
      el.style.fontWeight = '400';
      el.style.fontStyle = 'normal';
      break;
    default:
      break;
  }
}

export function resolveAssetUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (/^assets\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    const fileName = trimmed.slice('assets/'.length);
    return `/api/assets/${encodeURIComponent(fileName)}`;
  }
  return trimmed;
}

function applyLsdStyleToElement(el: HTMLElement, style: LsdStyle, applyLayoutBox = true): void {
  if (style.bgcolor) {
    el.style.backgroundColor = style.bgcolor;
  }
  if (style.bgimage) {
    const resolvedBg = resolveAssetUrl(style.bgimage);
    el.style.backgroundImage = `url("${resolvedBg.replace(/"/g, '\\"')}")`;
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
  }
  if (style.font) {
    el.style.fontFamily = style.font;
  }
  if (style.fontsize !== undefined) {
    el.style.fontSize = `${style.fontsize}px`;
  }
  if (style.fontcolor) {
    el.style.color = style.fontcolor;
  }
  applyFontEffect(el, style.fontefect);

  if (applyLayoutBox) {
    if (style.halign) {
      el.style.textAlign = style.halign;
      el.style.alignItems = mapHAlignToFlex(style.halign);
    }
    if (style.valign) {
      el.style.justifyContent = mapVAlignToFlex(style.valign);
    }
    if (style.padding) {
      el.style.padding = `${style.padding.top}px ${style.padding.right}px ${style.padding.bottom}px ${style.padding.left}px`;
    }
  }
}

function appendInlineSpans(
  parent: HTMLElement,
  spans: readonly InlineSpan[],
  doc: Document,
): void {
  for (const span of spans) {
    let node: Node = doc.createTextNode(span.text);

    if (span.marks.includes('code')) {
      const codeEl = doc.createElement('code');
      codeEl.className = 'sd-slide-inline-code';
      codeEl.append(node);
      node = codeEl;
    }
    if (span.marks.includes('strikethrough')) {
      const delEl = doc.createElement('del');
      delEl.append(node);
      node = delEl;
    }
    if (span.marks.includes('italic')) {
      const emEl = doc.createElement('em');
      emEl.append(node);
      node = emEl;
    }
    if (span.marks.includes('bold')) {
      const strongEl = doc.createElement('strong');
      strongEl.append(node);
      node = strongEl;
    }
    if (span.href) {
      const linkEl = doc.createElement('a');
      linkEl.className = 'sd-slide-link';
      linkEl.href = span.href;
      linkEl.target = '_blank';
      linkEl.rel = 'noopener noreferrer';
      linkEl.append(node);
      node = linkEl;
    }

    parent.append(node);
  }
}

interface TokenStyleResolver {
  (token: LsdTokenName): LsdStyle;
}

function renderListNode(
  list: ListBlockNode,
  doc: Document,
  resolveTokenStyle: TokenStyleResolver,
): HTMLElement {
  const listEl = doc.createElement(list.ordered ? 'ol' : 'ul');
  listEl.className = list.ordered ? 'sd-slide-ol' : 'sd-slide-ul';
  if (list.ordered && list.start !== 1) {
    (listEl as HTMLOListElement).start = list.start;
  }

  const liStyle = resolveTokenStyle('li');

  for (const item of list.items) {
    const li = doc.createElement('li');
    li.className = 'sd-slide-li';
    applyLsdStyleToElement(li, liStyle, false);
    appendInlineSpans(li, item.spans, doc);

    for (const childList of item.children) {
      li.append(renderListNode(childList, doc, resolveTokenStyle));
    }

    listEl.append(li);
  }

  return listEl;
}

function renderBlockNode(
  block: BlockNode,
  doc: Document,
  meta: DeckMeta,
  resolveTokenStyle: TokenStyleResolver,
  mermaidCompiler: RawMermaidCompiler | undefined,
  pendingMermaidTasks: Promise<void>[],
): HTMLElement {
  switch (block.type) {
    case 'heading': {
      const tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      const el = doc.createElement(tag);
      el.className = `sd-slide-heading sd-slide-${tag}`;
      if (block.level === 1 || block.level === 2 || block.level === 3) {
        applyLsdStyleToElement(el, resolveTokenStyle(tag as LsdTokenName), false);
      }
      appendInlineSpans(el, block.spans, doc);
      return el;
    }

    case 'paragraph': {
      const p = doc.createElement('p');
      p.className = 'sd-slide-p';
      applyLsdStyleToElement(p, resolveTokenStyle('p'), false);
      appendInlineSpans(p, block.spans, doc);
      return p;
    }

    case 'list': {
      return renderListNode(block, doc, resolveTokenStyle);
    }

    case 'blockquote': {
      const bq = doc.createElement('blockquote');
      bq.className = 'sd-slide-blockquote';
      applyLsdStyleToElement(bq, resolveTokenStyle('blockquote'), false);
      for (const inner of block.blocks) {
        bq.append(
          renderBlockNode(
            inner,
            doc,
            meta,
            resolveTokenStyle,
            mermaidCompiler,
            pendingMermaidTasks,
          ),
        );
      }
      return bq;
    }

    case 'code': {
      const wrapper = doc.createElement('div');
      wrapper.className = 'sd-slide-code-wrap';

      if (block.language.length > 0) {
        const langBadge = doc.createElement('span');
        langBadge.className = 'sd-slide-code-lang';
        langBadge.textContent = block.language;
        wrapper.append(langBadge);
      }

      const pre = doc.createElement('pre');
      pre.className = 'sd-slide-pre';
      const code = doc.createElement('code');
      code.className = 'sd-slide-code';
      applyLsdStyleToElement(code, resolveTokenStyle('code'), false);
      code.textContent = block.source;
      pre.append(code);
      wrapper.append(pre);
      return wrapper;
    }

    case 'table': {
      const table = doc.createElement('table');
      table.className = 'sd-slide-table';

      const thead = doc.createElement('thead');
      const headRow = doc.createElement('tr');
      for (let c = 0; c < block.headers.length; c += 1) {
        const th = doc.createElement('th');
        const align = block.alignments[c];
        if (align) {
          th.style.textAlign = align;
        }
        appendInlineSpans(th, block.headers[c] ?? [], doc);
        headRow.append(th);
      }
      thead.append(headRow);
      table.append(thead);

      const tbody = doc.createElement('tbody');
      for (const row of block.rows) {
        const tr = doc.createElement('tr');
        for (let c = 0; c < row.length; c += 1) {
          const td = doc.createElement('td');
          const align = block.alignments[c];
          if (align) {
            td.style.textAlign = align;
          }
          appendInlineSpans(td, row[c] ?? [], doc);
          tr.append(td);
        }
        tbody.append(tr);
      }
      table.append(tbody);
      return table;
    }

    case 'image': {
      const figure = doc.createElement('figure');
      figure.className = 'sd-slide-figure';
      const img = doc.createElement('img');
      img.className = 'sd-slide-img';
      img.src = resolveAssetUrl(block.src);
      img.alt = block.alt;
      img.loading = 'lazy';
      figure.append(img);
      if (block.alt.length > 0) {
        const caption = doc.createElement('figcaption');
        caption.className = 'sd-slide-figcaption';
        caption.textContent = block.alt;
        figure.append(caption);
      }
      return figure;
    }

    case 'mermaid': {
      const box = doc.createElement('div');
      box.className = 'sd-slide-mermaid';
      box.dataset['mermaidSource'] = block.source;

      const loading = doc.createElement('div');
      loading.className = 'sd-mermaid-loading';
      loading.textContent = 'Renderizando diagrama Mermaid...';
      box.append(loading);

      const task = renderMermaidToSvg(block.source, meta.theme, doc, mermaidCompiler).then(
        (result) => {
          if (result.ok) {
            box.replaceChildren(result.svg);
          } else {
            const errCard = doc.createElement('div');
            errCard.className = 'sd-mermaid-error';
            const errTitle = doc.createElement('strong');
            errTitle.textContent = 'Erro no diagrama Mermaid';
            const errDetail = doc.createElement('pre');
            errDetail.textContent = result.errorMessage;
            errCard.append(errTitle, errDetail);
            box.replaceChildren(errCard);
          }
        },
      );
      pendingMermaidTasks.push(task);

      return box;
    }
  }
}

export function renderSlideToElement(options: RenderSlideOptions): HTMLElement {
  const doc = options.doc ?? document;
  const { slide, layout: rawLayout, meta, mermaidCompiler, onMermaidSettled } = options;
  const layout = applyPaletteToLayout(rawLayout, meta.palette);
  const dims = getVirtualSlideDimensions(meta.aspectRatio);

  const canvas = doc.createElement('div');
  canvas.className = `sd-slide-canvas sd-slide-theme-${meta.theme}`;
  canvas.style.width = `${dims.width}px`;
  canvas.style.height = `${dims.height}px`;

  if (layout.numCols > 0 && layout.numRows > 0) {
    canvas.style.gridTemplateColumns = `repeat(${layout.numCols}, minmax(0, 1fr))`;
    canvas.style.gridTemplateRows = `repeat(${layout.numRows}, minmax(0, 1fr))`;
  }

  // Fundo e tipografia padrão do layout (com fallback pelo tema)
  const fallbackBg = meta.theme === 'light' ? '#f7f5f0' : '#161512';
  const fallbackFg = meta.theme === 'light' ? '#1e1c1a' : '#e0dedb';
  canvas.style.backgroundColor = layout.defaultStyle.bgcolor ?? fallbackBg;
  canvas.style.color = layout.defaultStyle.fontcolor ?? fallbackFg;
  if (layout.defaultStyle.bgimage) {
    const safeUrl = resolveAssetUrl(layout.defaultStyle.bgimage).replace(/"/g, '\\"');
    const scrim =
      meta.theme === 'light'
        ? 'linear-gradient(rgba(247, 245, 240, 0.55), rgba(247, 245, 240, 0.55))'
        : 'linear-gradient(rgba(10, 16, 24, 0.48), rgba(10, 16, 24, 0.48))';
    canvas.style.backgroundImage = `${scrim}, url("${safeUrl}")`;
    canvas.style.backgroundSize = 'cover';
    canvas.style.backgroundPosition = 'center';
  }
  if (layout.defaultStyle.font) {
    canvas.style.fontFamily = layout.defaultStyle.font;
  }

  const pendingMermaidTasks: Promise<void>[] = [];

  for (const quad of Object.values(layout.quadrilaterals)) {
    const cell = doc.createElement('div');
    cell.className = 'sd-slide-quad';
    cell.dataset['quadId'] = quad.id;
    cell.style.gridColumn = `${quad.minCol + 1} / ${quad.maxCol + 2}`;
    cell.style.gridRow = `${quad.minRow + 1} / ${quad.maxRow + 2}`;

    // default.bgimage cobre o canvas inteiro; cada bloco só recebe bgimage se declarado no próprio bloco
    const baseWithoutBgImage: { -readonly [K in keyof LsdStyle]: LsdStyle[K] } = {
      ...layout.defaultStyle,
    };
    delete baseWithoutBgImage.bgimage;
    const mergedQuadStyle = mergeStyle(baseWithoutBgImage, quad.style);
    applyLsdStyleToElement(cell, mergedQuadStyle, true);

    const resolveTokenStyle: TokenStyleResolver = (token) =>
      mergeStyle(layout.defaultTokenStyles[token], quad.tokenStyles[token]);

    const blocks = slide.blocks[quad.id] ?? [];
    for (const block of blocks) {
      cell.append(
        renderBlockNode(
          block,
          doc,
          meta,
          resolveTokenStyle,
          mermaidCompiler,
          pendingMermaidTasks,
        ),
      );
    }

    canvas.append(cell);
  }

  if (pendingMermaidTasks.length > 0 && onMermaidSettled) {
    void Promise.allSettled(pendingMermaidTasks).then(() => {
      onMermaidSettled();
    });
  }

  return canvas;
}

export function renderLayoutPreviewToElement(
  rawLayout: LsdLayout,
  meta: DeckMeta,
  doc: Document = document,
): HTMLElement {
  const layout = applyPaletteToLayout(rawLayout, meta.palette);
  const dims = getVirtualSlideDimensions(meta.aspectRatio);
  const canvas = doc.createElement('div');
  canvas.className = `sd-slide-canvas sd-slide-theme-${meta.theme} sd-layout-preview-canvas`;
  canvas.style.width = `${dims.width}px`;
  canvas.style.height = `${dims.height}px`;
  canvas.style.backgroundColor = layout.defaultStyle.bgcolor ?? '#161512';

  if (layout.numCols > 0 && layout.numRows > 0) {
    canvas.style.gridTemplateColumns = `repeat(${layout.numCols}, minmax(0, 1fr))`;
    canvas.style.gridTemplateRows = `repeat(${layout.numRows}, minmax(0, 1fr))`;
  }

  for (const quad of Object.values(layout.quadrilaterals)) {
    const cell = doc.createElement('div');
    cell.className = 'sd-layout-preview-quad';
    cell.style.gridColumn = `${quad.minCol + 1} / ${quad.maxCol + 2}`;
    cell.style.gridRow = `${quad.minRow + 1} / ${quad.maxRow + 2}`;
    if (quad.style.bgcolor) {
      cell.style.backgroundColor = quad.style.bgcolor;
    }

    const badge = doc.createElement('span');
    badge.className = 'sd-layout-preview-id';
    badge.textContent = `:: ${quad.id}`;

    const coords = doc.createElement('span');
    coords.className = 'sd-layout-preview-meta';
    coords.textContent = `${Math.round(quad.w * 100)}% × ${Math.round(quad.h * 100)}%`;

    cell.append(badge, coords);
    canvas.append(cell);
  }

  return canvas;
}

/**
 * Rede de segurança anti-corte no palco: reduz suavemente a fonte de qualquer quadrilátero
 * cujo conteúdo real exceda sua altura visível (até piso legível de 70%).
 */
export function fitSlideOverflow(canvas: HTMLElement): number {
  const quads = canvas.querySelectorAll<HTMLElement>('.sd-slide-quad');
  let adjustedCount = 0;

  for (const cell of quads) {
    const clientH = cell.clientHeight;
    if (clientH <= 0 || cell.scrollHeight <= clientH + 2) {
      continue;
    }
    const baseSize =
      Number.parseFloat(cell.style.fontSize) ||
      Number.parseFloat(
        typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? window.getComputedStyle(cell).fontSize
          : '32',
      ) ||
      32;

    const scales = [0.92, 0.85, 0.78, 0.72, 0.68];
    for (const scale of scales) {
      cell.style.fontSize = `${Math.max(16, Math.round(baseSize * scale))}px`;
      if (cell.scrollHeight <= cell.clientHeight + 2) {
        break;
      }
    }
    cell.dataset['fitScaled'] = 'true';
    adjustedCount += 1;
  }

  return adjustedCount;
}

export function attachStageScaler(
  viewport: HTMLElement,
  canvas: HTMLElement,
  virtualWidth: number,
  virtualHeight: number,
): () => void {
  function applyScale(): void {
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const scale = Math.min(rect.width / virtualWidth, rect.height / virtualHeight);
    canvas.style.transform = `scale(${scale})`;
    fitSlideOverflow(canvas);
  }

  applyScale();

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      applyScale();
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }

  return () => {};
}
