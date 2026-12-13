import type {
  BlockNode,
  Diagnostic,
  InlineMark,
  InlineSpan,
  ListBlockNode,
  ListItemNode,
  TableAlign,
} from './types.js';
import { isSafeAssetOrImageUrl, isSafeLinkUrl } from './url-safety.js';

export interface NumberedLine {
  readonly line: number;
  readonly text: string;
}

const HEADING_PATTERN = /^(#{1,6})\s+(.*)$/;
const FENCE_OPEN_PATTERN = /^(`{3,}|~{3,})\s*([^\s`~]*)\s*$/;
const UNORDERED_LIST_PATTERN = /^(\s*)([-*+])\s+(.*)$/;
const ORDERED_LIST_PATTERN = /^(\s*)(\d+)\.\s+(.*)$/;
const BLOCKQUOTE_PATTERN = /^>\s?(.*)$/;
const TABLE_SEPARATOR_CELL_PATTERN = /^:?-{3,}:?$/;

interface ParsedBracketDestination {
  readonly label: string;
  readonly url: string;
  readonly length: number;
}

function parseBracketDestination(text: string): ParsedBracketDestination | null {
  if (!text.startsWith('[')) {
    return null;
  }
  const closeBracket = text.indexOf(']', 1);
  if (closeBracket === -1 || text[closeBracket + 1] !== '(') {
    return null;
  }

  let depth = 1;
  let pos = closeBracket + 2;
  while (pos < text.length && depth > 0) {
    const ch = text[pos];
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
    }
    pos += 1;
  }

  if (depth !== 0) {
    return null;
  }

  return {
    label: text.slice(1, closeBracket),
    url: text.slice(closeBracket + 2, pos - 1).trim(),
    length: pos,
  };
}

function parseStandaloneImageLine(trimmed: string): { readonly alt: string; readonly src: string } | null {
  if (!trimmed.startsWith('![')) {
    return null;
  }
  const parsed = parseBracketDestination(trimmed.slice(1));
  if (!parsed || parsed.length + 1 !== trimmed.length) {
    return null;
  }
  return {
    alt: parsed.label.trim(),
    src: parsed.url,
  };
}

function sameMarks(a: readonly InlineMark[], b: readonly InlineMark[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function pushSpan(target: InlineSpan[], span: InlineSpan): void {
  if (span.text.length === 0) {
    return;
  }
  const previous = target[target.length - 1];
  if (
    previous &&
    previous.href === undefined &&
    span.href === undefined &&
    sameMarks(previous.marks, span.marks)
  ) {
    target[target.length - 1] = {
      text: previous.text + span.text,
      marks: previous.marks,
    };
    return;
  }
  target.push(span);
}

function sortMarks(marks: readonly InlineMark[]): readonly InlineMark[] {
  const order: readonly InlineMark[] = ['bold', 'italic', 'strikethrough', 'code'];
  const unique = new Set(marks);
  return order.filter((m) => unique.has(m));
}

export function parseInlineSpans(
  text: string,
  line: number,
  slideIndex: number | null,
  diagnostics: Diagnostic[],
  activeMarks: readonly InlineMark[] = [],
): readonly InlineSpan[] {
  const spans: InlineSpan[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const rest = text.slice(cursor);

    // Inline code (`...`)
    if (rest.startsWith('`')) {
      const end = rest.indexOf('`', 1);
      if (end > 1) {
        const codeText = rest.slice(1, end);
        pushSpan(spans, {
          text: codeText,
          marks: sortMarks([...activeMarks, 'code']),
        });
        cursor += end + 1;
        continue;
      }
    }

    // Link [label](url) com suporte a parênteses balanceados na URL
    if (rest.startsWith('[')) {
      const linkMatch = parseBracketDestination(rest);
      if (linkMatch) {
        const label = linkMatch.label;
        const rawUrl = linkMatch.url;
        if (isSafeLinkUrl(rawUrl)) {
          const inner = parseInlineSpans(label, line, slideIndex, diagnostics, activeMarks);
          for (const innerSpan of inner) {
            pushSpan(spans, {
              text: innerSpan.text,
              marks: innerSpan.marks,
              href: rawUrl,
            });
          }
        } else {
          diagnostics.push({
            severity: 'error',
            code: 'UNSAFE_URL',
            slideIndex,
            line,
            message: `Link com esquema bloqueado ou inseguro: "${rawUrl}".`,
          });
          pushSpan(spans, {
            text: label,
            marks: sortMarks(activeMarks),
          });
        }
        cursor += linkMatch.length;
        continue;
      }
    }

    // Bold + Italic (***...***)
    if (rest.startsWith('***')) {
      const end = rest.indexOf('***', 3);
      if (end > 3) {
        const inner = parseInlineSpans(
          rest.slice(3, end),
          line,
          slideIndex,
          diagnostics,
          sortMarks([...activeMarks, 'bold', 'italic']),
        );
        for (const innerSpan of inner) {
          pushSpan(spans, innerSpan);
        }
        cursor += end + 3;
        continue;
      }
    }

    // Bold (**...**)
    if (rest.startsWith('**')) {
      const end = rest.indexOf('**', 2);
      if (end > 2) {
        const inner = parseInlineSpans(
          rest.slice(2, end),
          line,
          slideIndex,
          diagnostics,
          sortMarks([...activeMarks, 'bold']),
        );
        for (const innerSpan of inner) {
          pushSpan(spans, innerSpan);
        }
        cursor += end + 2;
        continue;
      }
    }

    // Strikethrough (~~...~~)
    if (rest.startsWith('~~')) {
      const end = rest.indexOf('~~', 2);
      if (end > 2) {
        const inner = parseInlineSpans(
          rest.slice(2, end),
          line,
          slideIndex,
          diagnostics,
          sortMarks([...activeMarks, 'strikethrough']),
        );
        for (const innerSpan of inner) {
          pushSpan(spans, innerSpan);
        }
        cursor += end + 2;
        continue;
      }
    }

    // Italic (*...*)
    if (rest.startsWith('*') && !rest.startsWith('**')) {
      const end = rest.indexOf('*', 1);
      if (end > 1) {
        const inner = parseInlineSpans(
          rest.slice(1, end),
          line,
          slideIndex,
          diagnostics,
          sortMarks([...activeMarks, 'italic']),
        );
        for (const innerSpan of inner) {
          pushSpan(spans, innerSpan);
        }
        cursor += end + 1;
        continue;
      }
    }

    // Plain character
    pushSpan(spans, {
      text: text[cursor] ?? '',
      marks: sortMarks(activeMarks),
    });
    cursor += 1;
  }

  return spans;
}

function splitTableCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|')) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.split('|').map((cell) => cell.trim());
}

function parseTableSeparator(line: string): TableAlign[] | null {
  if (!line.includes('|')) {
    return null;
  }
  const cells = splitTableCells(line);
  if (cells.length === 0) {
    return null;
  }
  const alignments: TableAlign[] = [];
  for (const cell of cells) {
    if (!TABLE_SEPARATOR_CELL_PATTERN.test(cell)) {
      return null;
    }
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) {
      alignments.push('center');
    } else if (right) {
      alignments.push('right');
    } else if (left) {
      alignments.push('left');
    } else {
      alignments.push(null);
    }
  }
  return alignments;
}

interface ParsedListLine {
  readonly indent: number;
  readonly ordered: boolean;
  readonly start: number;
  readonly content: string;
  readonly line: number;
}

function matchListLine(entry: NumberedLine): ParsedListLine | null {
  const unordered = UNORDERED_LIST_PATTERN.exec(entry.text);
  if (unordered) {
    return {
      indent: (unordered[1] ?? '').replace(/\t/g, '  ').length,
      ordered: false,
      start: 1,
      content: unordered[3] ?? '',
      line: entry.line,
    };
  }
  const ordered = ORDERED_LIST_PATTERN.exec(entry.text);
  if (ordered) {
    return {
      indent: (ordered[1] ?? '').replace(/\t/g, '  ').length,
      ordered: true,
      start: Number(ordered[2] ?? '1'),
      content: ordered[3] ?? '',
      line: entry.line,
    };
  }
  return null;
}

function parseListRecursive(
  entries: readonly ParsedListLine[],
  startIndex: number,
  baseIndent: number,
  slideIndex: number | null,
  diagnostics: Diagnostic[],
): { readonly list: ListBlockNode; readonly nextIndex: number } {
  const first = entries[startIndex];
  if (!first) {
    return {
      list: { type: 'list', ordered: false, start: 1, items: [] },
      nextIndex: startIndex,
    };
  }

  const ordered = first.ordered;
  const start = first.start;
  const items: ListItemNode[] = [];
  let i = startIndex;

  while (i < entries.length) {
    const current = entries[i];
    if (!current || current.indent < baseIndent) {
      break;
    }
    if (current.indent > baseIndent) {
      const lastItem = items[items.length - 1];
      if (lastItem) {
        const nested = parseListRecursive(
          entries,
          i,
          current.indent,
          slideIndex,
          diagnostics,
        );
        items[items.length - 1] = {
          spans: lastItem.spans,
          children: [...lastItem.children, nested.list],
        };
        i = nested.nextIndex;
        continue;
      }
      break;
    }
    if (current.ordered !== ordered) {
      break;
    }
    items.push({
      spans: parseInlineSpans(current.content.trim(), current.line, slideIndex, diagnostics),
      children: [],
    });
    i += 1;
  }

  return {
    list: {
      type: 'list',
      ordered,
      start,
      items,
    },
    nextIndex: i,
  };
}

function isBlockStart(
  lines: readonly NumberedLine[],
  index: number,
): boolean {
  const entry = lines[index];
  if (!entry) {
    return false;
  }
  const trimmed = entry.text.trim();
  if (trimmed.length === 0) {
    return true;
  }
  if (
    HEADING_PATTERN.test(trimmed) ||
    FENCE_OPEN_PATTERN.test(trimmed) ||
    parseStandaloneImageLine(trimmed) !== null ||
    BLOCKQUOTE_PATTERN.test(trimmed) ||
    matchListLine(entry) !== null
  ) {
    return true;
  }
  const nextEntry = lines[index + 1];
  if (trimmed.includes('|') && nextEntry && parseTableSeparator(nextEntry.text) !== null) {
    return true;
  }
  return false;
}

export function parseMarkdownBlocks(
  lines: readonly NumberedLine[],
  slideIndex: number | null,
  diagnostics: Diagnostic[],
): readonly BlockNode[] {
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const entry = lines[i];
    if (!entry) {
      i += 1;
      continue;
    }

    const trimmed = entry.text.trim();
    if (trimmed.length === 0) {
      i += 1;
      continue;
    }

    // Fenced code block or Mermaid block
    const fenceMatch = FENCE_OPEN_PATTERN.exec(trimmed);
    if (fenceMatch) {
      const fenceChars = fenceMatch[1] ?? '```';
      const fenceChar = fenceChars[0] ?? '`';
      const fenceLen = fenceChars.length;
      const language = (fenceMatch[2] ?? '').trim();
      const bodyLines: string[] = [];
      i += 1;

      while (i < lines.length) {
        const candidate = lines[i];
        if (!candidate) {
          break;
        }
        const candidateTrimmed = candidate.text.trim();
        const isClosing =
          candidateTrimmed.length >= fenceLen &&
          [...candidateTrimmed].every((ch) => ch === fenceChar);
        if (isClosing) {
          i += 1;
          break;
        }
        bodyLines.push(candidate.text);
        i += 1;
      }

      const source = bodyLines.join('\n');
      if (language.toLowerCase() === 'mermaid') {
        blocks.push({ type: 'mermaid', source });
      } else {
        blocks.push({ type: 'code', language, source });
      }
      continue;
    }

    // Heading (# .. ######)
    const headingMatch = HEADING_PATTERN.exec(trimmed);
    if (headingMatch) {
      const level = (headingMatch[1]?.length ?? 1) as 1 | 2 | 3 | 4 | 5 | 6;
      const content = (headingMatch[2] ?? '').trim();
      blocks.push({
        type: 'heading',
        level,
        spans: parseInlineSpans(content, entry.line, slideIndex, diagnostics),
      });
      i += 1;
      continue;
    }

    // Standalone image (![alt](src)) com suporte a parênteses balanceados
    const imageMatch = parseStandaloneImageLine(trimmed);
    if (imageMatch) {
      const { alt, src } = imageMatch;
      if (isSafeAssetOrImageUrl(src)) {
        blocks.push({ type: 'image', alt, src });
      } else {
        diagnostics.push({
          severity: 'error',
          code: 'UNSAFE_URL',
          slideIndex,
          line: entry.line,
          message: `Imagem com URL ou caminho inseguro: "${src}".`,
        });
      }
      i += 1;
      continue;
    }

    // Blockquote (> ...)
    if (BLOCKQUOTE_PATTERN.test(trimmed)) {
      const quoteLines: NumberedLine[] = [];
      while (i < lines.length) {
        const current = lines[i];
        if (!current) {
          break;
        }
        const bqMatch = BLOCKQUOTE_PATTERN.exec(current.text.trim());
        if (!bqMatch) {
          break;
        }
        quoteLines.push({ line: current.line, text: bqMatch[1] ?? '' });
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        blocks: parseMarkdownBlocks(quoteLines, slideIndex, diagnostics),
      });
      continue;
    }

    // GFM Table
    const nextEntry = lines[i + 1];
    if (trimmed.includes('|') && nextEntry) {
      const alignments = parseTableSeparator(nextEntry.text);
      if (alignments !== null) {
        const headerCells = splitTableCells(entry.text);
        const headers = headerCells.map((cell) =>
          parseInlineSpans(cell, entry.line, slideIndex, diagnostics),
        );
        const rows: (readonly InlineSpan[])[][] = [];
        i += 2;

        while (i < lines.length) {
          const rowEntry = lines[i];
          if (!rowEntry) {
            break;
          }
          const rowTrimmed = rowEntry.text.trim();
          if (rowTrimmed.length === 0 || !rowTrimmed.includes('|')) {
            break;
          }
          const cells = splitTableCells(rowEntry.text).map((cell) =>
            parseInlineSpans(cell, rowEntry.line, slideIndex, diagnostics),
          );
          rows.push(cells);
          i += 1;
        }

        blocks.push({
          type: 'table',
          headers,
          alignments,
          rows,
        });
        continue;
      }
    }

    // List (ordered or unordered, possibly nested)
    if (matchListLine(entry) !== null) {
      const listEntries: ParsedListLine[] = [];
      while (i < lines.length) {
        const current = lines[i];
        if (!current) {
          break;
        }
        const matched = matchListLine(current);
        if (!matched) {
          break;
        }
        listEntries.push(matched);
        i += 1;
      }

      let listCursor = 0;
      while (listCursor < listEntries.length) {
        const head = listEntries[listCursor];
        if (!head) {
          break;
        }
        const parsed = parseListRecursive(
          listEntries,
          listCursor,
          head.indent,
          slideIndex,
          diagnostics,
        );
        blocks.push(parsed.list);
        listCursor = parsed.nextIndex;
      }
      continue;
    }

    // Paragraph (consecutive non-block lines)
    const paragraphParts: string[] = [trimmed];
    const startLineNum = entry.line;
    i += 1;
    while (i < lines.length && !isBlockStart(lines, i)) {
      const current = lines[i];
      if (!current) {
        break;
      }
      paragraphParts.push(current.text.trim());
      i += 1;
    }
    blocks.push({
      type: 'paragraph',
      spans: parseInlineSpans(paragraphParts.join(' '), startLineNum, slideIndex, diagnostics),
    });
  }

  return blocks;
}
