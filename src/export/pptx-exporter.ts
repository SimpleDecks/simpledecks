import type PptxGenJS from 'pptxgenjs';
import {
  applyPaletteToLayout,
  type AspectRatio,
  type BlockNode,
  type DeckDocument,
  type DeckTheme,
  type InlineSpan,
  type ListBlockNode,
  type LsdLayout,
  type LsdPadding,
  type LsdQuadrilateral,
  type LsdStyle,
  type LsdTokenName,
  type TableBlockNode,
} from '../domain/index.js';
import { getVirtualSlideDimensions, renderMermaidToSvg, resolveAssetUrl } from '../render/index.js';

export interface PptxBoxInches {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly innerX: number;
  readonly innerY: number;
  readonly innerW: number;
  readonly innerH: number;
}

export type MermaidPngRasterizer = (
  source: string,
  theme: DeckTheme,
) => Promise<string | null>;

export type ImageDataResolver = (src: string) => Promise<string | null>;

export interface ExportPptxOptions {
  readonly deck: DeckDocument;
  readonly layouts: Readonly<Record<string, LsdLayout>>;
  readonly fallbackLayout: LsdLayout;
  readonly mermaidRasterizer?: MermaidPngRasterizer;
  readonly imageDataResolver?: ImageDataResolver;
}

const SLIDE_INCHES_16_9 = { width: 13.333, height: 7.5 } as const;
const SLIDE_INCHES_4_3 = { width: 10.0, height: 7.5 } as const;

export function getPptxSlideDimensions(aspectRatio: AspectRatio): {
  readonly width: number;
  readonly height: number;
  readonly layoutName: 'LAYOUT_WIDE' | 'LAYOUT_4x3';
} {
  if (aspectRatio === '4:3') {
    return { ...SLIDE_INCHES_4_3, layoutName: 'LAYOUT_4x3' };
  }
  return { ...SLIDE_INCHES_16_9, layoutName: 'LAYOUT_WIDE' };
}

export function computePptxBox(
  quad: LsdQuadrilateral,
  aspectRatio: AspectRatio,
  padding?: LsdPadding,
): PptxBoxInches {
  const slideDims = getPptxSlideDimensions(aspectRatio);
  const virtualDims = getVirtualSlideDimensions(aspectRatio);

  const x = Number((quad.x * slideDims.width).toFixed(4));
  const y = Number((quad.y * slideDims.height).toFixed(4));
  const w = Number((quad.w * slideDims.width).toFixed(4));
  const h = Number((quad.h * slideDims.height).toFixed(4));

  const padTop = ((padding?.top ?? 32) / virtualDims.height) * slideDims.height;
  const padBottom = ((padding?.bottom ?? 32) / virtualDims.height) * slideDims.height;
  const padLeft = ((padding?.left ?? 44) / virtualDims.width) * slideDims.width;
  const padRight = ((padding?.right ?? 44) / virtualDims.width) * slideDims.width;

  const innerX = Number((x + padLeft).toFixed(4));
  const innerY = Number((y + padTop).toFixed(4));
  const innerW = Number(Math.max(0.5, w - padLeft - padRight).toFixed(4));
  const innerH = Number(Math.max(0.3, h - padTop - padBottom).toFixed(4));

  return { x, y, w, h, innerX, innerY, innerW, innerH };
}

function stripHashHex(hex: string | undefined, fallback: string): string {
  if (!hex) {
    return fallback;
  }
  const clean = hex.replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return clean.toUpperCase();
  }
  if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    return clean.slice(0, 6).toUpperCase();
  }
  return fallback;
}

function pxToPt(px: number): number {
  // Base virtual 1920x1080 -> 13.333in x 7.5in (144 px/in => 1 pt = 2 px)
  return Math.max(8, Math.round(px * 0.5));
}

function mergeStyle(base: LsdStyle | undefined, override: LsdStyle | undefined): LsdStyle {
  return {
    ...(base ?? {}),
    ...(override ?? {}),
  };
}

export async function defaultMermaidBrowserRasterizer(
  source: string,
  theme: DeckTheme,
): Promise<string | null> {
  if (typeof document === 'undefined' || typeof XMLSerializer === 'undefined') {
    return null;
  }
  const rendered = await renderMermaidToSvg(source, theme, document);
  if (!rendered.ok) {
    return null;
  }

  const svg = rendered.svg;
  const viewBox = svg.getAttribute('viewBox');
  let baseWidth = 960;
  let baseHeight = 540;
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
      baseWidth = Math.max(200, Math.round(parts[2] ?? 960));
      baseHeight = Math.max(120, Math.round(parts[3] ?? 540));
    }
  }

  svg.setAttribute('width', String(baseWidth));
  svg.setAttribute('height', String(baseHeight));

  const serialized = new XMLSerializer().serializeToString(svg);
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Falha ao carregar SVG para rasterização PNG 3x.'));
      image.src = blobUrl;
    });

    const scale = 3;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(baseWidth * scale);
    canvas.height = Math.round(baseHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, baseWidth, baseHeight);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function spansToTextRuns(
  spans: readonly InlineSpan[],
  baseOpts: PptxGenJS.TextPropsOptions,
  breakAfterLast = true,
): PptxGenJS.TextProps[] {
  const runs: PptxGenJS.TextProps[] = [];
  for (let i = 0; i < spans.length; i += 1) {
    const span = spans[i];
    if (!span) {
      continue;
    }
    const isLast = i === spans.length - 1;
    const isCode = span.marks.includes('code');
    const opts: PptxGenJS.TextPropsOptions = {
      ...baseOpts,
      bold: Boolean(baseOpts.bold) || span.marks.includes('bold'),
      italic: Boolean(baseOpts.italic) || span.marks.includes('italic'),
      breakLine: isLast && breakAfterLast,
    };
    if (span.marks.includes('strikethrough')) {
      opts.strike = true;
    }
    if (isCode) {
      opts.fontFace = 'Courier New';
    }
    if (span.href) {
      opts.hyperlink = { url: span.href };
    }
    runs.push({ text: span.text, options: opts });
  }
  return runs;
}

function appendListRuns(
  list: ListBlockNode,
  runs: PptxGenJS.TextProps[],
  baseOpts: PptxGenJS.TextPropsOptions,
  indentLevel: number,
): void {
  for (const item of list.items) {
    const itemOpts: PptxGenJS.TextPropsOptions = {
      ...baseOpts,
      bullet: list.ordered ? { type: 'number', numberStartAt: list.start } : true,
      indentLevel,
    };
    runs.push(...spansToTextRuns(item.spans, itemOpts, true));
    for (const child of item.children) {
      appendListRuns(child, runs, baseOpts, indentLevel + 1);
    }
  }
}

function buildPptxTableRows(
  table: TableBlockNode,
  fontFace: string,
  baseFontPt: number,
  textColor: string,
): PptxGenJS.TableRow[] {
  const rows: PptxGenJS.TableRow[] = [];

  const headerRow: PptxGenJS.TableCell[] = table.headers.map((cellSpans, colIdx) => ({
    text: cellSpans.map((s) => s.text).join(''),
    options: {
      bold: true,
      fontFace,
      fontSize: Math.max(10, baseFontPt - 2),
      color: 'D4962A',
      fill: { color: '302E2B' },
      align: table.alignments[colIdx] ?? 'left',
      border: { type: 'solid', pt: 0.75, color: '3C3A37' },
    },
  }));
  rows.push(headerRow);

  for (const dataRow of table.rows) {
    const pptxRow: PptxGenJS.TableCell[] = dataRow.map((cellSpans, colIdx) => ({
      text: cellSpans.map((s) => s.text).join(''),
      options: {
        fontFace,
        fontSize: Math.max(10, baseFontPt - 2),
        color: textColor,
        fill: { color: '262421' },
        align: table.alignments[colIdx] ?? 'left',
        border: { type: 'solid', pt: 0.5, color: '3C3A37' },
      },
    }));
    rows.push(pptxRow);
  }

  return rows;
}

export async function defaultBrowserImageDataResolver(src: string): Promise<string | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return null;
  }
  const resolved = resolveAssetUrl(src);
  if (resolved.startsWith('data:image/')) {
    return resolved;
  }
  try {
    const res = await fetch(resolved);
    if (!res.ok) {
      return null;
    }
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function exportDeckToPptx(options: ExportPptxOptions): Promise<Uint8Array> {
  const { deck, layouts, fallbackLayout } = options;
  const rasterizer = options.mermaidRasterizer ?? defaultMermaidBrowserRasterizer;
  const imageResolver = options.imageDataResolver ?? defaultBrowserImageDataResolver;

  const pptxModule = await import('pptxgenjs');
  const PptxCtor = pptxModule.default;
  const pptx = new PptxCtor();

  const slideDims = getPptxSlideDimensions(deck.meta.aspectRatio);
  pptx.layout = slideDims.layoutName;
  pptx.title = deck.meta.title;
  if (deck.meta.author) {
    pptx.author = deck.meta.author;
  }

  const defaultBgHex = deck.meta.theme === 'light' ? 'F7F5F0' : '161512';
  const defaultFgHex = deck.meta.theme === 'light' ? '1E1C1A' : 'E0DEDB';

  for (const slideNode of deck.slides) {
    const rawLayout = layouts[slideNode.layoutRef] ?? fallbackLayout;
    const layout = applyPaletteToLayout(rawLayout, deck.meta.palette);
    const pptxSlide = pptx.addSlide();
    const bgDataUrl = layout.defaultStyle.bgimage
      ? await imageResolver(layout.defaultStyle.bgimage)
      : null;
    if (bgDataUrl) {
      pptxSlide.background = { data: bgDataUrl };
    } else {
      pptxSlide.background = {
        color: stripHashHex(layout.defaultStyle.bgcolor, defaultBgHex),
      };
    }

    if (slideNode.notes.length > 0) {
      pptxSlide.addNotes(slideNode.notes);
    }

    for (const quad of Object.values(layout.quadrilaterals)) {
      const mergedStyle = mergeStyle(layout.defaultStyle, quad.style);
      const box = computePptxBox(quad, deck.meta.aspectRatio, mergedStyle.padding);

      if (quad.style.bgcolor) {
        pptxSlide.addShape(pptx.ShapeType.rect, {
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          fill: { color: stripHashHex(quad.style.bgcolor, defaultBgHex) },
          line: { color: stripHashHex(quad.style.bgcolor, defaultBgHex), pt: 0 },
        });
      }

      const blocks = slideNode.blocks[quad.id] ?? [];
      if (blocks.length === 0) {
        continue;
      }

      const resolveTokenStyle = (token: LsdTokenName): LsdStyle =>
        mergeStyle(layout.defaultTokenStyles[token], quad.tokenStyles[token]);

      const fontFace = mergedStyle.font ?? 'Arial';
      const baseFontPt = pxToPt(mergedStyle.fontsize ?? 32);
      const baseColor = stripHashHex(mergedStyle.fontcolor, defaultFgHex);
      const halign = mergedStyle.halign ?? 'left';
      const valign = mergedStyle.valign === 'center' ? 'middle' : (mergedStyle.valign ?? 'top');

      const textRuns: PptxGenJS.TextProps[] = [];
      const tables: TableBlockNode[] = [];
      const mermaidBlocks: string[] = [];
      const imageBlocks: Array<{ readonly src: string; readonly alt: string }> = [];

      const collectBlocks = (items: readonly BlockNode[], isQuote = false): void => {
        for (const block of items) {
          switch (block.type) {
            case 'heading': {
              const token =
                block.level <= 3 ? (`h${block.level}` as LsdTokenName) : undefined;
              const tokenStyle = token ? resolveTokenStyle(token) : {};
              const scale = block.level === 1 ? 1.85 : block.level === 2 ? 1.4 : 1.15;
              const headingOpts: PptxGenJS.TextPropsOptions = {
                fontFace: tokenStyle.font ?? fontFace,
                fontSize: Math.round(baseFontPt * scale),
                color: stripHashHex(tokenStyle.fontcolor, baseColor),
                bold: true,
                italic: isQuote,
              };
              textRuns.push(...spansToTextRuns(block.spans, headingOpts, true));
              break;
            }
            case 'paragraph': {
              const pStyle = resolveTokenStyle('p');
              const pOpts: PptxGenJS.TextPropsOptions = {
                fontFace: pStyle.font ?? fontFace,
                fontSize: pStyle.fontsize ? pxToPt(pStyle.fontsize) : baseFontPt,
                color: stripHashHex(pStyle.fontcolor, baseColor),
                italic: isQuote,
              };
              textRuns.push(...spansToTextRuns(block.spans, pOpts, true));
              break;
            }
            case 'list': {
              const liStyle = resolveTokenStyle('li');
              const liOpts: PptxGenJS.TextPropsOptions = {
                fontFace: liStyle.font ?? fontFace,
                fontSize: liStyle.fontsize ? pxToPt(liStyle.fontsize) : baseFontPt,
                color: stripHashHex(liStyle.fontcolor, baseColor),
              };
              appendListRuns(block, textRuns, liOpts, 0);
              break;
            }
            case 'blockquote': {
              collectBlocks(block.blocks, true);
              break;
            }
            case 'code': {
              const codeStyle = resolveTokenStyle('code');
              textRuns.push({
                text: block.source,
                options: {
                  fontFace: 'Courier New',
                  fontSize: Math.max(10, Math.round(baseFontPt * 0.78)),
                  color: stripHashHex(codeStyle.fontcolor, 'D4962A'),
                  breakLine: true,
                },
              });
              break;
            }
            case 'table': {
              tables.push(block);
              break;
            }
            case 'mermaid': {
              mermaidBlocks.push(block.source);
              break;
            }
            case 'image': {
              imageBlocks.push({ src: block.src, alt: block.alt });
              break;
            }
          }
        }
      };

      collectBlocks(blocks);

      const hasTables = tables.length > 0;
      const hasMermaid = mermaidBlocks.length > 0;
      const hasImages = imageBlocks.length > 0;
      const hasText = textRuns.length > 0;

      // Calcula faixas verticais proporcionais dentro do quadrilátero se houver múltiplos tipos
      const sectionsCount =
        (hasText ? 1 : 0) +
        (hasTables ? tables.length : 0) +
        (hasMermaid ? mermaidBlocks.length : 0) +
        (hasImages ? imageBlocks.length : 0);
      let cursorY = box.innerY;
      const sliceHeight = sectionsCount > 0 ? box.innerH / sectionsCount : box.innerH;

      if (hasText) {
        const textH = sectionsCount === 1 ? box.innerH : sliceHeight;
        pptxSlide.addText(textRuns, {
          x: box.innerX,
          y: cursorY,
          w: box.innerW,
          h: textH,
          align: halign,
          valign,
          margin: 4,
          wrap: true,
        });
        cursorY += textH;
      }

      for (const table of tables) {
        const tableRows = buildPptxTableRows(table, fontFace, baseFontPt, baseColor);
        pptxSlide.addTable(tableRows, {
          x: box.innerX,
          y: cursorY,
          w: box.innerW,
          h: sectionsCount === 1 ? box.innerH : sliceHeight,
        });
        cursorY += sliceHeight;
      }

      for (const mermaidSource of mermaidBlocks) {
        const pngDataUrl = await rasterizer(mermaidSource, deck.meta.theme);
        const imgH = sectionsCount === 1 ? box.innerH : sliceHeight;
        if (pngDataUrl) {
          pptxSlide.addImage({
            data: pngDataUrl,
            x: box.innerX,
            y: cursorY,
            w: box.innerW,
            h: imgH,
            sizing: { type: 'contain', w: box.innerW, h: imgH },
          });
        } else {
          pptxSlide.addText(mermaidSource, {
            x: box.innerX,
            y: cursorY,
            w: box.innerW,
            h: imgH,
            fontFace: 'Courier New',
            fontSize: 11,
            color: 'D4962A',
            valign: 'middle',
            align: 'center',
          });
        }
        cursorY += imgH;
      }

      for (const imgBlock of imageBlocks) {
        const imgDataUrl = await imageResolver(imgBlock.src);
        const imgH = sectionsCount === 1 ? box.innerH : sliceHeight;
        if (imgDataUrl) {
          pptxSlide.addImage({
            data: imgDataUrl,
            x: box.innerX,
            y: cursorY,
            w: box.innerW,
            h: imgH,
            sizing: { type: 'contain', w: box.innerW, h: imgH },
          });
        } else {
          pptxSlide.addText(`[Imagem: ${imgBlock.alt || imgBlock.src}]`, {
            x: box.innerX,
            y: cursorY,
            w: box.innerW,
            h: imgH,
            fontFace,
            fontSize: Math.max(10, baseFontPt - 2),
            color: '9E9B97',
            italic: true,
            valign: 'middle',
            align: 'center',
          });
        }
        cursorY += imgH;
      }
    }
  }

  const output = await pptx.write({ outputType: 'uint8array' });
  return output instanceof Uint8Array ? output : new Uint8Array(output as ArrayBuffer);
}
