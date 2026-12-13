import type {
  AspectRatio,
  BlockNode,
  DeckDocument,
  InlineSpan,
  ListBlockNode,
  LsdLayout,
  LsdQuadrilateral,
  LsdStyle,
  SlideNode,
} from './types.js';

export type FitStatus = 'ok' | 'tight' | 'overflow';

export interface BlockFitReport {
  readonly slideIndex: number;
  readonly layoutName: string;
  readonly quadId: string;
  readonly boxWidthPx: number;
  readonly boxHeightPx: number;
  readonly innerHeightPx: number;
  readonly estimatedHeightPx: number;
  readonly occupancyRatio: number;
  readonly status: FitStatus;
  readonly suggestion: string;
}

export interface DeckFitReport {
  readonly issues: readonly BlockFitReport[];
  readonly overflowCount: number;
  readonly tightCount: number;
}

const VIRTUAL_W_16_9 = 1920;
const VIRTUAL_W_4_3 = 1440;
const VIRTUAL_H = 1080;
const DEFAULT_BASE_FONT_PX = 32;
const BLOCK_GAP_PX = 20;
const LIST_ITEM_GAP_PX = 10;

const TIGHT_THRESHOLD = 1.02;
const OVERFLOW_THRESHOLD = 1.15;

function mergeStyle(base: LsdStyle | undefined, override: LsdStyle | undefined): LsdStyle {
  return { ...(base ?? {}), ...(override ?? {}) };
}

function spansTextLength(spans: readonly InlineSpan[]): number {
  let total = 0;
  for (const s of spans) {
    total += s.text.length;
  }
  return total;
}

function estimateWrappedLines(textLength: number, innerWidthPx: number, charWidthPx: number): number {
  if (textLength <= 0) {
    return 0;
  }
  const charsPerLine = Math.max(8, Math.floor(innerWidthPx / Math.max(6, charWidthPx)));
  return Math.max(1, Math.ceil(textLength / charsPerLine));
}

function estimateListHeight(
  list: ListBlockNode,
  innerWidthPx: number,
  fontPx: number,
  depth = 0,
): number {
  const indentPx = (depth + 1) * fontPx * 1.35;
  const availWidth = Math.max(120, innerWidthPx - indentPx);
  let total = 0;

  for (let i = 0; i < list.items.length; i += 1) {
    const item = list.items[i];
    if (!item) {
      continue;
    }
    const len = spansTextLength(item.spans);
    const lines = estimateWrappedLines(len, availWidth, fontPx * 0.53);
    total += lines * fontPx * 1.35;

    for (const childList of item.children) {
      total += LIST_ITEM_GAP_PX + estimateListHeight(childList, innerWidthPx, fontPx, depth + 1);
    }
    if (i < list.items.length - 1) {
      total += LIST_ITEM_GAP_PX;
    }
  }
  return total;
}

function estimateBlockHeight(block: BlockNode, innerWidthPx: number, baseFontPx: number): number {
  switch (block.type) {
    case 'heading': {
      const scale =
        block.level === 1
          ? 2.1
          : block.level === 2
            ? 1.55
            : block.level === 3
              ? 1.25
              : 1.05;
      const fontPx = baseFontPx * scale;
      const len = spansTextLength(block.spans);
      const lines = estimateWrappedLines(len, innerWidthPx, fontPx * 0.56);
      return lines * fontPx * 1.18;
    }
    case 'paragraph': {
      const text = block.spans.map((s) => s.text).join('');
      const explicitLines = text.split('\n');
      let totalLines = 0;
      for (const line of explicitLines) {
        totalLines += Math.max(1, estimateWrappedLines(line.length, innerWidthPx, baseFontPx * 0.53));
      }
      return totalLines * baseFontPx * 1.4;
    }
    case 'list': {
      return estimateListHeight(block, innerWidthPx, baseFontPx);
    }
    case 'blockquote': {
      const quoteWidth = Math.max(120, innerWidthPx - 54);
      let inner = 32; // padding top + bottom
      for (let i = 0; i < block.blocks.length; i += 1) {
        const sub = block.blocks[i];
        if (!sub) {
          continue;
        }
        inner += estimateBlockHeight(sub, quoteWidth, baseFontPx);
        if (i < block.blocks.length - 1) {
          inner += BLOCK_GAP_PX;
        }
      }
      return inner;
    }
    case 'code': {
      const codeFont = baseFontPx * 0.78;
      const codeWidth = Math.max(120, innerWidthPx - 56);
      const rawLines = block.source.split('\n');
      let totalLines = 0;
      for (const line of rawLines) {
        totalLines += Math.max(1, estimateWrappedLines(line.length, codeWidth, codeFont * 0.6));
      }
      return 48 + totalLines * codeFont * 1.45;
    }
    case 'table': {
      const tableFont = baseFontPx * 0.85;
      const colCount = Math.max(1, block.headers.length);
      const colWidth = Math.max(80, innerWidthPx / colCount - 36);
      const rowHeight = (cells: readonly (readonly InlineSpan[])[]): number => {
        let maxLines = 1;
        for (const cell of cells) {
          const lines = estimateWrappedLines(spansTextLength(cell), colWidth, tableFont * 0.55);
          if (lines > maxLines) {
            maxLines = lines;
          }
        }
        return maxLines * tableFont * 1.32 + 28;
      };
      let total = rowHeight(block.headers);
      for (const row of block.rows) {
        total += rowHeight(row);
      }
      return total;
    }
    case 'mermaid': {
      const nonEmpty = block.source.split('\n').filter((l) => l.trim().length > 0).length;
      return Math.min(540, 180 + nonEmpty * 26);
    }
    case 'image': {
      return 280;
    }
  }
}

function buildSuggestion(
  quad: LsdQuadrilateral,
  occupancyRatio: number,
  layout: LsdLayout,
): string {
  const excessPct = Math.max(10, Math.round((1 - 1 / occupancyRatio) * 100));
  const titleQuad = layout.quadrilaterals['t'];
  const hints: string[] = [];

  if (quad.id !== 't' && titleQuad && titleQuad.h >= 0.32) {
    hints.push(
      `o título "t" está ocupando ${Math.round(titleQuad.h * 100)}% da altura — reduza as linhas de "t" no .mdl para dar mais área a "${quad.id}"`,
    );
  }
  hints.push(`enxugue ~${excessPct}% do texto de ":: ${quad.id}" movendo detalhes para ":: notes"`);
  if (quad.w <= 0.4) {
    hints.push(`ou use um layout com coluna mais larga para "${quad.id}"`);
  }
  return hints.join('; ');
}

/**
 * Avalia o encaixe (texto ↔ espaço ↔ layout) de todos os blocos de um único slide.
 */
export function evaluateSlideFit(
  slide: SlideNode,
  layout: LsdLayout,
  aspectRatio: AspectRatio = '16:9',
): readonly BlockFitReport[] {
  const virtualW = aspectRatio === '4:3' ? VIRTUAL_W_4_3 : VIRTUAL_W_16_9;
  const virtualH = VIRTUAL_H;
  const reports: BlockFitReport[] = [];

  for (const quad of Object.values(layout.quadrilaterals)) {
    const blocks = slide.blocks[quad.id] ?? [];
    if (blocks.length === 0) {
      continue;
    }

    const merged = mergeStyle(layout.defaultStyle, quad.style);
    const pad = merged.padding ?? { top: 32, left: 44, bottom: 32, right: 44 };
    const boxWidthPx = Math.round(quad.w * virtualW);
    const boxHeightPx = Math.round(quad.h * virtualH);
    const innerWidthPx = Math.max(120, boxWidthPx - pad.left - pad.right);
    const innerHeightPx = Math.max(60, boxHeightPx - pad.top - pad.bottom);
    const baseFontPx = merged.fontsize ?? DEFAULT_BASE_FONT_PX;

    let estimatedHeightPx = 0;
    for (let i = 0; i < blocks.length; i += 1) {
      const node = blocks[i];
      if (!node) {
        continue;
      }
      estimatedHeightPx += estimateBlockHeight(node, innerWidthPx, baseFontPx);
      if (i < blocks.length - 1) {
        estimatedHeightPx += BLOCK_GAP_PX;
      }
    }

    const occupancyRatio = Number((estimatedHeightPx / innerHeightPx).toFixed(2));
    const status: FitStatus =
      occupancyRatio > OVERFLOW_THRESHOLD
        ? 'overflow'
        : occupancyRatio > TIGHT_THRESHOLD
          ? 'tight'
          : 'ok';

    if (status !== 'ok') {
      reports.push({
        slideIndex: slide.index,
        layoutName: layout.name,
        quadId: quad.id,
        boxWidthPx,
        boxHeightPx,
        innerHeightPx,
        estimatedHeightPx: Math.round(estimatedHeightPx),
        occupancyRatio,
        status,
        suggestion: buildSuggestion(quad, occupancyRatio, layout),
      });
    }
  }

  return reports;
}

/**
 * Avalia o encaixe (fitting) de todos os slides de uma apresentação compilada.
 */
export function evaluateDeckFit(
  deck: DeckDocument,
  layouts: Readonly<Record<string, LsdLayout>>,
  fallbackLayout?: LsdLayout,
): DeckFitReport {
  const issues: BlockFitReport[] = [];
  for (const slide of deck.slides) {
    const layout = layouts[slide.layoutRef] ?? fallbackLayout;
    if (!layout) {
      continue;
    }
    issues.push(...evaluateSlideFit(slide, layout, deck.meta.aspectRatio));
  }

  let overflowCount = 0;
  let tightCount = 0;
  for (const item of issues) {
    if (item.status === 'overflow') {
      overflowCount += 1;
    } else if (item.status === 'tight') {
      tightCount += 1;
    }
  }

  return { issues, overflowCount, tightCount };
}
