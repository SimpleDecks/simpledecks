/**
 * Localizador puro de trechos-fonte (Click-to-Source) para arquivos .mdx e .mdl.
 * Permite mapear um clique numa região (`quadId`) do slide no palco para as linhas
 * e deslocamentos de caracteres exatos no editor esquerdo (.mdx) e no editor direito (.mdl).
 */

export interface SourceRangeMatch {
  /** Linha inicial 1-based. */
  readonly startLine: number;
  /** Linha final 1-based (inclusive). */
  readonly endLine: number;
  /** Offset inicial (0-based) no texto normalizado (\n). */
  readonly startOffset: number;
  /** Offset final (exclusive, 0-based) no texto normalizado (\n). */
  readonly endOffset: number;
  /** Lista ordenada de linhas 1-based a destacar visualmente no editor. */
  readonly matchedLines: readonly number[];
  /** Indica se a região clicada foi encontrada explicitamente no código-fonte. */
  readonly found: boolean;
}

interface IndexedLine {
  readonly lineNumber: number; // 1-based
  readonly text: string;
  readonly startOffset: number;
  readonly endOffset: number;
}

const FRONTMATTER_KV_PATTERN = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/;
const FRONTMATTER_INDENTED_PATTERN = /^\s+(?:-\s+.*|[a-zA-Z0-9_-]+\s*:.*)$/;
const HTML_COMMENT_LINE_PATTERN = /^<!--[\s\S]*?-->$/;
const FENCE_TOGGLE_PATTERN = /^(`{3,}|~{3,})/;
const DIRECTIVE_PATTERN = /^::\s*([a-zA-Z0-9_-]+)(?:\s+(.*))?$/;
const PROPERTY_LINE_PATTERN =
  /^([a-zA-Z0-9]+)(?:\.([a-zA-Z0-9]+))?\.([a-zA-Z0-9]+)\s*=\s*"([^"]*)"\s*$/;

function indexLines(source: string): IndexedLine[] {
  // Normaliza CRLF para LF para garantir offsets 1:1 com textarea.value no navegador
  const normalized = source.replace(/\r\n/g, '\n');
  const result: IndexedLine[] = [];
  let offset = 0;
  let lineNumber = 1;

  while (offset <= normalized.length) {
    const nextNewline = normalized.indexOf('\n', offset);
    if (nextNewline === -1) {
      const text = normalized.slice(offset);
      result.push({
        lineNumber,
        text,
        startOffset: offset,
        endOffset: offset + text.length,
      });
      break;
    }
    const text = normalized.slice(offset, nextNewline);
    result.push({
      lineNumber,
      text,
      startOffset: offset,
      endOffset: nextNewline,
    });
    offset = nextNewline + 1;
    lineNumber += 1;
  }

  return result;
}

function findFrontmatterBodyStart(lines: readonly IndexedLine[]): number {
  if (lines.length < 3 || (lines[0]?.text.trim() ?? '') !== '---') {
    return 0;
  }
  for (let i = 1; i < lines.length; i += 1) {
    const raw = lines[i]?.text ?? '';
    const trimmed = raw.trim();
    if (trimmed === '---') {
      return i + 1;
    }
    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      continue;
    }
    if (!FRONTMATTER_KV_PATTERN.test(trimmed) && !FRONTMATTER_INDENTED_PATTERN.test(raw)) {
      return 0;
    }
  }
  return 0;
}

function splitIndexedSlides(bodyLines: readonly IndexedLine[]): IndexedLine[][] {
  const slides: IndexedLine[][] = [];
  let current: IndexedLine[] = [];
  let fenceChar: string | null = null;
  let fenceLen = 0;

  for (const entry of bodyLines) {
    const trimmed = entry.text.trim();
    if (fenceChar !== null) {
      current.push(entry);
      if (trimmed.length >= fenceLen && [...trimmed].every((ch) => ch === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }

    const fenceMatch = FENCE_TOGGLE_PATTERN.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '```';
      fenceChar = marker[0] ?? '`';
      fenceLen = marker.length;
      current.push(entry);
      continue;
    }

    if (trimmed === '---') {
      if (current.some((l) => l.text.trim().length > 0)) {
        slides.push(current);
      }
      current = [];
      continue;
    }

    current.push(entry);
  }

  if (current.some((l) => l.text.trim().length > 0)) {
    slides.push(current);
  }

  return slides;
}

function trimBlankEdgeLines(entries: readonly IndexedLine[]): IndexedLine[] {
  let start = 0;
  let end = entries.length - 1;
  while (start <= end && (entries[start]?.text.trim().length ?? 0) === 0) {
    start += 1;
  }
  while (end >= start && (entries[end]?.text.trim().length ?? 0) === 0) {
    end -= 1;
  }
  return entries.slice(start, end + 1);
}

function buildMatchFromEntries(
  entries: readonly IndexedLine[],
  found: boolean,
): SourceRangeMatch {
  if (entries.length === 0) {
    return {
      startLine: 1,
      endLine: 1,
      startOffset: 0,
      endOffset: 0,
      matchedLines: [],
      found: false,
    };
  }
  const first = entries[0]!;
  const last = entries[entries.length - 1]!;
  return {
    startLine: first.lineNumber,
    endLine: last.lineNumber,
    startOffset: first.startOffset,
    endOffset: last.endOffset,
    matchedLines: entries.map((e) => e.lineNumber),
    found,
  };
}

/**
 * Localiza o trecho exato no arquivo .mdx correspondente ao `quadId` do `slideIndex`.
 */
export function locateMdxBlockRange(
  mdxSource: string,
  slideIndex: number,
  quadId: string,
): SourceRangeMatch {
  const allLines = indexLines(mdxSource);
  if (allLines.length === 0) {
    return { startLine: 1, endLine: 1, startOffset: 0, endOffset: 0, matchedLines: [], found: false };
  }

  const bodyStart = findFrontmatterBodyStart(allLines);
  const slides = splitIndexedSlides(allLines.slice(bodyStart));
  const slideLines = slides[slideIndex];
  if (!slideLines || slideLines.length === 0) {
    return { startLine: 1, endLine: 1, startOffset: 0, endOffset: 0, matchedLines: [], found: false };
  }

  const normalizedTarget = quadId.trim();
  // Agrupa trechos contíguos do bloco alvo (evitando que reabertura posterior
  // no mesmo slide faça a seleção de texto atravessar linhas de outro bloco).
  const matchedSegments: IndexedLine[][] = [];
  let activeSegment: IndexedLine[] | null = null;
  let currentTarget = 'default';
  let hasExplicitDefaultContent = false;
  let inNotes = false;
  let fenceChar: string | null = null;
  let fenceLen = 0;

  const pushToTarget = (entry: IndexedLine): void => {
    if (!activeSegment) {
      activeSegment = [];
      matchedSegments.push(activeSegment);
    }
    activeSegment.push(entry);
  };

  for (const entry of slideLines) {
    const trimmed = entry.text.trim();

    if (fenceChar !== null) {
      if (!inNotes && currentTarget === normalizedTarget) {
        pushToTarget(entry);
      }
      if (trimmed.length >= fenceLen && [...trimmed].every((ch) => ch === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }

    const fenceMatch = FENCE_TOGGLE_PATTERN.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '```';
      fenceChar = marker[0] ?? '`';
      fenceLen = marker.length;
      if (!inNotes && currentTarget === normalizedTarget) {
        if (currentTarget === 'default') {
          hasExplicitDefaultContent = true;
        }
        pushToTarget(entry);
      }
      continue;
    }

    const dirMatch = DIRECTIVE_PATTERN.exec(trimmed);
    if (dirMatch) {
      const directive = dirMatch[1] ?? '';
      if (directive === 'layout' || directive === 'template') {
        activeSegment = null;
        continue;
      }
      if (directive === 'notes') {
        inNotes = true;
        activeSegment = null;
        continue;
      }
      inNotes = false;
      currentTarget = directive;
      if (currentTarget === normalizedTarget) {
        if (currentTarget === 'default') {
          hasExplicitDefaultContent = true;
        }
        activeSegment = [];
        matchedSegments.push(activeSegment);
        activeSegment.push(entry);
      } else {
        activeSegment = null;
      }
      continue;
    }

    if (inNotes) {
      continue;
    }

    if (HTML_COMMENT_LINE_PATTERN.test(trimmed)) {
      // Comentário HTML isolado antes do início do bloco não inicia o bloco `default` implícito
      if (currentTarget === normalizedTarget && activeSegment !== null) {
        pushToTarget(entry);
      }
      continue;
    }

    if (currentTarget === normalizedTarget) {
      if (currentTarget === 'default' && !hasExplicitDefaultContent) {
        if (trimmed.length === 0) {
          continue;
        }
        hasExplicitDefaultContent = true;
      }
      pushToTarget(entry);
    }
  }

  const trimmedSegments = matchedSegments
    .map((seg) => trimBlankEdgeLines(seg))
    .filter((seg) => seg.length > 0);

  if (trimmedSegments.length > 0) {
    const primary = trimmedSegments[0]!;
    const allMatchedLines = Array.from(
      new Set(trimmedSegments.flatMap((seg) => seg.map((e) => e.lineNumber))),
    ).sort((a, b) => a - b);
    const first = primary[0]!;
    const last = primary[primary.length - 1]!;
    return {
      startLine: first.lineNumber,
      endLine: last.lineNumber,
      startOffset: first.startOffset,
      endOffset: last.endOffset,
      matchedLines: allMatchedLines,
      found: true,
    };
  }

  // Fallback: aponta para o início do slide clicado para contextualizar o autor
  const nonBlankSlide = trimBlankEdgeLines(slideLines);
  const fallbackEntry = nonBlankSlide[0] ? [nonBlankSlide[0]] : [slideLines[0]!];
  return buildMatchFromEntries(fallbackEntry, false);
}

function matrixRowContainsQuad(lineText: string, quadId: string): boolean {
  const trimmed = lineText.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
    return false;
  }
  const inner = trimmed.slice(1, -1);
  const cells = inner.split('|').map((cell) => cell.trim());
  return cells.includes(quadId);
}

/**
 * Localiza no arquivo .mdl as linhas que definem a região `quadId`
 * (regras de estilo `<quadId>.*` e linhas da matriz LSD onde `<quadId>` aparece).
 */
export function locateMdlQuadRange(mdlSource: string, quadId: string): SourceRangeMatch {
  const allLines = indexLines(mdlSource);
  if (allLines.length === 0) {
    return { startLine: 1, endLine: 1, startOffset: 0, endOffset: 0, matchedLines: [], found: false };
  }

  const normalizedTarget = quadId.trim();
  const matrixEntries: IndexedLine[] = [];
  const styleSegments: IndexedLine[][] = [];
  let activeStyleSegment: IndexedLine[] | null = null;
  const defaultEntries: IndexedLine[] = [];

  for (const entry of allLines) {
    const trimmed = entry.text.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
    if (matrixRowContainsQuad(trimmed, normalizedTarget)) {
      matrixEntries.push(entry);
      activeStyleSegment = null;
      continue;
    }
    const propMatch = PROPERTY_LINE_PATTERN.exec(trimmed);
    if (propMatch) {
      const target = propMatch[1] ?? '';
      if (target === normalizedTarget) {
        if (!activeStyleSegment) {
          activeStyleSegment = [];
          styleSegments.push(activeStyleSegment);
        }
        activeStyleSegment.push(entry);
      } else {
        activeStyleSegment = null;
        if (target === 'default') {
          defaultEntries.push(entry);
        }
      }
    } else {
      activeStyleSegment = null;
    }
  }

  const styleEntries = styleSegments.flat();

  // Destacamos visualmente TANTO a matriz quanto TODAS as regras de estilo da região,
  // mas focamos a seleção de texto no primeiro bloco contíguo de regras do `quadId`
  // (sem jamais selecionar linhas de outro bloco que estejam intercaladas no .mdl).
  const allMatchedLines = Array.from(
    new Set([...matrixEntries, ...styleEntries].map((e) => e.lineNumber)),
  ).sort((a, b) => a - b);

  if (styleSegments.length > 0) {
    const primary = styleSegments[0]!;
    const first = primary[0]!;
    const last = primary[primary.length - 1]!;
    return {
      startLine: first.lineNumber,
      endLine: last.lineNumber,
      startOffset: first.startOffset,
      endOffset: last.endOffset,
      matchedLines: allMatchedLines,
      found: true,
    };
  }

  if (matrixEntries.length > 0) {
    const first = matrixEntries[0]!;
    const last = matrixEntries[matrixEntries.length - 1]!;
    return {
      startLine: first.lineNumber,
      endLine: last.lineNumber,
      startOffset: first.startOffset,
      endOffset: last.endOffset,
      matchedLines: allMatchedLines,
      found: true,
    };
  }

  if (defaultEntries.length > 0) {
    return buildMatchFromEntries(defaultEntries, false);
  }

  return buildMatchFromEntries([allLines[0]!], false);
}
