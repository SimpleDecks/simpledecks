import { compileDeck, type Diagnostic } from '../../../src/domain/index.js';
import type {
  ExternalDeckAnalysis,
  ExternalSlideElement,
  ExternalSlideSummary,
} from './external-deck.js';

export interface DeterministicConversionResult {
  readonly targetName: string;
  readonly mdxContent: string;
  readonly slideCount: number;
  readonly diagnostics: readonly Diagnostic[];
  readonly hasErrors: boolean;
  readonly layoutSummary: Readonly<Record<string, number>>;
}

function slugifyFileName(rawFileName: string): string {
  const stem = rawFileName.replace(/\.[^.]+$/, '');
  const slug = stem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${slug || 'apresentacao-convertida'}.mdx`;
}

function escapeYamlScalar(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length === 0) {
    return '"Apresentação"';
  }
  if (/[:#"'[\]{}|>&*!?%@`,-]/.test(clean)) {
    return `"${clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return clean;
}

/**
 * Neutraliza linhas que poderiam ser interpretadas como separador de slide (`---`)
 * ou diretiva SimpleDeck (`:: ...`) dentro de texto literal vindo de PPTX/PDF.
 */
function sanitizeMdxLines(rawText: string): string {
  return rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (/^-{3,}$/.test(trimmed)) {
        return '\\---';
      }
      if (/^::\s/.test(trimmed) || trimmed === '::') {
        return `\\${trimmed}`;
      }
      if (/^```/.test(trimmed)) {
        return `\\${trimmed}`;
      }
      return line;
    })
    .join('\n')
    .trim();
}

function formatTableMarkdown(rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) {
    return '';
  }
  const colCount = Math.max(1, ...rows.map((r) => r.length));
  const normalizeRow = (row: readonly string[]): string[] => {
    const out: string[] = [];
    for (let i = 0; i < colCount; i += 1) {
      const cell = (row[i] ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|').trim();
      out.push(cell);
    }
    return out;
  };

  const header = normalizeRow(rows[0] ?? []);
  const sep = Array.from({ length: colCount }, () => '---');
  const body = rows.slice(1).map(normalizeRow);
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ];
  return lines.join('\n');
}

function renderElementMarkdown(el: ExternalSlideElement, slideIndex: number): string {
  if (el.type === 'image') {
    if (!el.assetPath) {
      return '';
    }
    return `![Imagem do slide ${slideIndex}](${el.assetPath})`;
  }
  if (el.type === 'table' && el.tableRows && el.tableRows.length > 0) {
    return formatTableMarkdown(el.tableRows);
  }
  if (el.text) {
    return sanitizeMdxLines(el.text);
  }
  return '';
}

function joinMarkdownBlocks(elements: readonly ExternalSlideElement[], slideIndex: number): string {
  return elements
    .map((el) => renderElementMarkdown(el, slideIndex))
    .filter((chunk) => chunk.length > 0)
    .join('\n\n');
}

function convertSingleSlide(slide: ExternalSlideSummary): {
  readonly layout: string;
  readonly mdx: string;
} {
  const titleEl = slide.elements.find((el) => el.type === 'title');
  const titleText = sanitizeMdxLines(
    titleEl?.text?.replace(/\n+/g, ' ').trim() || slide.title || `Slide ${slide.index}`,
  );
  const remaining = slide.elements.filter((el) => el !== titleEl);
  const notesBlock =
    slide.notes.trim().length > 0
      ? `\n:: notes\n${sanitizeMdxLines(slide.notes)}`
      : '';

  // 1. Capa (slide 1 com subtítulo ou poucos elementos)
  const hasSubtitle = remaining.some((el) => el.type === 'subtitle');
  const nonSubtitle = remaining.filter((el) => el.type !== 'subtitle');
  if (
    slide.index === 1 &&
    (slide.layoutHint === 'capa.mdl' || (hasSubtitle && nonSubtitle.length <= 1))
  ) {
    const subContent = joinMarkdownBlocks(remaining, slide.index);
    const parts = [
      ':: layout capa.mdl',
      ':: t',
      `# ${titleText}`,
    ];
    if (subContent.length > 0) {
      parts.push(':: s', subContent);
    }
    return { layout: 'capa.mdl', mdx: `${parts.join('\n')}${notesBlock}` };
  }

  // 2. Tabela + leitura complementar (tabela-com-leitura.mdl: t, a, b)
  const tables = remaining.filter((el) => el.type === 'table');
  const nonTables = remaining.filter((el) => el.type !== 'table');
  if (tables.length > 0 && nonTables.length > 0) {
    const tableMd = joinMarkdownBlocks(tables, slide.index);
    const readMd = joinMarkdownBlocks(nonTables, slide.index);
    if (tableMd.length > 0 && readMd.length > 0) {
      return {
        layout: 'tabela-com-leitura.mdl',
        mdx: [
          ':: layout tabela-com-leitura.mdl',
          ':: t',
          `## ${titleText}`,
          ':: a',
          tableMd,
          ':: b',
          readMd,
        ].join('\n') + notesBlock,
      };
    }
  }

  // 3. Evidência/imagem + comentário lateral (evidencia-comentada.mdl: t, a, b)
  const images = remaining.filter((el) => el.type === 'image' && Boolean(el.assetPath));
  const nonImages = remaining.filter((el) => el.type !== 'image');
  if (images.length > 0 && nonImages.length > 0) {
    const imgMd = joinMarkdownBlocks(images, slide.index);
    const textMd = joinMarkdownBlocks(nonImages, slide.index);
    if (imgMd.length > 0 && textMd.length > 0) {
      return {
        layout: 'evidencia-comentada.mdl',
        mdx: [
          ':: layout evidencia-comentada.mdl',
          ':: t',
          `## ${titleText}`,
          ':: a',
          imgMd,
          ':: b',
          textMd,
        ].join('\n') + notesBlock,
      };
    }
  }

  // 4. Três colunas lado a lado (indicadores.mdl: t, a, b, c)
  const col3Left = remaining.filter((el) => el.region.w <= 0.45 && el.region.x < 0.3);
  const col3Mid = remaining.filter(
    (el) => el.region.w <= 0.45 && el.region.x >= 0.3 && el.region.x < 0.62,
  );
  const col3Right = remaining.filter((el) => el.region.w <= 0.45 && el.region.x >= 0.62);
  const col3Covered = col3Left.length + col3Mid.length + col3Right.length;
  if (
    col3Left.length > 0 &&
    col3Mid.length > 0 &&
    col3Right.length > 0 &&
    col3Covered === remaining.length
  ) {
    const aMd = joinMarkdownBlocks(col3Left, slide.index);
    const bMd = joinMarkdownBlocks(col3Mid, slide.index);
    const cMd = joinMarkdownBlocks(col3Right, slide.index);
    if (aMd && bMd && cMd) {
      return {
        layout: 'indicadores.mdl',
        mdx: [
          ':: layout indicadores.mdl',
          ':: t',
          `## ${titleText}`,
          ':: a',
          aMd,
          ':: b',
          bMd,
          ':: c',
          cMd,
        ].join('\n') + notesBlock,
      };
    }
  }

  // 5. Duas colunas lado a lado (duas-colunas.mdl: t, a, b)
  const col2Left = remaining.filter((el) => el.region.w <= 0.6 && el.region.x < 0.45);
  const col2Right = remaining.filter((el) => el.region.w <= 0.6 && el.region.x >= 0.45);
  if (
    col2Left.length > 0 &&
    col2Right.length > 0 &&
    col2Left.length + col2Right.length === remaining.length
  ) {
    const aMd = joinMarkdownBlocks(col2Left, slide.index);
    const bMd = joinMarkdownBlocks(col2Right, slide.index);
    if (aMd && bMd) {
      return {
        layout: 'duas-colunas.mdl',
        mdx: [
          ':: layout duas-colunas.mdl',
          ':: t',
          `## ${titleText}`,
          ':: a',
          aMd,
          ':: b',
          bMd,
        ].join('\n') + notesBlock,
      };
    }
  }

  // 6. Padrão fiel: titulo-conteudo.mdl (t, a) — preserva 100% do conteúdo em ordem visual
  const bodyMd = joinMarkdownBlocks(remaining, slide.index);
  const lines = [
    ':: t',
    `## ${titleText}`,
  ];
  if (bodyMd.length > 0) {
    lines.push(':: a', bodyMd);
  }
  return {
    layout: 'titulo-conteudo.mdl',
    mdx: `${lines.join('\n')}${notesBlock}`,
  };
}

/**
 * Converte deterministicamente (1:1, zero chamadas LLM) uma apresentação .pptx/.pdf
 * já analisada em um arquivo .mdx v2 validado pelo compilador do SimpleDeck.
 */
export function convertExternalDeckToSimpleDeck(
  analysis: ExternalDeckAnalysis,
): DeterministicConversionResult {
  const deckTitle = analysis.slides[0]?.title || analysis.fileName.replace(/\.[^.]+$/, '');
  const paletteLine =
    analysis.detectedTheme === 'light' ? 'palette: claro-editorial' : null;

  const frontmatterLines = [
    '---',
    `title: ${escapeYamlScalar(deckTitle)}`,
    'default_layout: titulo-conteudo.mdl',
    `aspect_ratio: ${analysis.aspectRatio}`,
    `theme: ${analysis.detectedTheme}`,
    ...(paletteLine ? [paletteLine] : []),
    '---',
  ];

  const layoutSummary: Record<string, number> = {};
  const slideBlocks: string[] = [];

  for (const slide of analysis.slides) {
    const converted = convertSingleSlide(slide);
    layoutSummary[converted.layout] = (layoutSummary[converted.layout] ?? 0) + 1;
    slideBlocks.push(converted.mdx);
  }

  const mdxContent = `${frontmatterLines.join('\n')}\n\n${slideBlocks.join('\n\n---\n\n')}\n`;
  const compiled = compileDeck(mdxContent, { includeBuiltins: true });
  const hasErrors = compiled.diagnostics.some((d) => d.severity === 'error');

  return {
    targetName: slugifyFileName(analysis.fileName),
    mdxContent,
    slideCount: compiled.slides.length,
    diagnostics: compiled.diagnostics,
    hasErrors,
    layoutSummary,
  };
}
