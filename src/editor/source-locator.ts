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
const FENCE_TOGGLE_PATTERN = /^(`{3,}|~{3,})/;
const DIRECTIVE_PATTERN = /^::\s*([a-zA-Z0-9_-]+)(?:\s+(.*))?$/;
const PROPERTY_LINE_PATTERN =
  /^([a-zA-Z0-9]+)(?:\.([a-zA-Z0-9]+))?\.([a-zA-Z0-9]+)\s*=\s*"([^"]*)"\s*$/;

function indexLines(source: string): IndexedLine[] {
  const result: IndexedLine[] = [];
  let offset = 0;
  let lineNumber = 1;

  while (offset <= source.length) {
    const nextNewline = source.indexOf('\n', offset);
    if (nextNewline === -1) {
      const raw = source.slice(offset);
      const text = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      result.push({
        lineNumber,
        text,
        startOffset: offset,
        endOffset: offset + raw.length,
      });
      break;
    }
    const raw = source.slice(offset, nextNewline);
    const text = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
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
  const matchedEntries: IndexedLine[] = [];
  let currentTarget = 'default';
  let inNotes = false;
  let fenceChar: string | null = null;
  let fenceLen = 0;

  for (const entry of slideLines) {
    const trimmed = entry.text.trim();

    if (fenceChar !== null) {
      if (!inNotes && currentTarget === normalizedTarget) {
        matchedEntries.push(entry);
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
        matchedEntries.push(entry);
      }
      continue;
    }

    const dirMatch = DIRECTIVE_PATTERN.exec(trimmed);
    if (dirMatch) {
      const directive = dirMatch[1] ?? '';
      if (directive === 'layout' || directive === 'template') {
        continue;
      }
      if (directive === 'notes') {
        inNotes = true;
        continue;
      }
      inNotes = false;
      currentTarget = directive;
      if (currentTarget === normalizedTarget) {
        matchedEntries.push(entry);
      }
      continue;
    }

    if (inNotes) {
      continue;
    }

    if (currentTarget === normalizedTarget) {
      matchedEntries.push(entry);
    }
  }

  const trimmedMatch = trimBlankEdgeLines(matchedEntries);
  if (trimmedMatch.length > 0) {
    return buildMatchFromEntries(trimmedMatch, true);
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
  const styleEntries: IndexedLine[] = [];
  const defaultEntries: IndexedLine[] = [];

  for (const entry of allLines) {
    const trimmed = entry.text.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
    if (matrixRowContainsQuad(trimmed, normalizedTarget)) {
      matrixEntries.push(entry);
      continue;
    }
    const propMatch = PROPERTY_LINE_PATTERN.exec(trimmed);
    if (propMatch) {
      const target = propMatch[1] ?? '';
      if (target === normalizedTarget) {
        styleEntries.push(entry);
      } else if (target === 'default') {
        defaultEntries.push(entry);
      }
    }
  }

  // Destacamos visualmente TANTO a matriz quanto as regras de estilo da região,
  // e focamos a seleção/rolagem prioritariamente nas regras de estilo (ou na matriz se não houver regras específicas).
  const allMatchedLines = Array.from(
    new Set([...matrixEntries, ...styleEntries].map((e) => e.lineNumber)),
  ).sort((a, b) => a - b);

  if (styleEntries.length > 0) {
    const first = styleEntries[0]!;
    const last = styleEntries[styleEntries.length - 1]!;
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
