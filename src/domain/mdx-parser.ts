import { getBuiltinLayouts } from './lsd-parser.js';
import { parseMarkdownBlocks, type NumberedLine } from './markdown-parser.js';
import type {
  AspectRatio,
  BlockNode,
  DeckDocument,
  DeckMeta,
  DeckTheme,
  Diagnostic,
  LayoutSource,
  LsdLayout,
  SlideNode,
} from './types.js';

export interface CompileDeckOptions {
  readonly layouts?: Readonly<Record<string, LsdLayout>>;
  readonly includeBuiltins?: boolean;
}

const FENCE_TOGGLE_PATTERN = /^(`{3,}|~{3,})/;
const FRONTMATTER_KV_PATTERN = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/;
const FRONTMATTER_INDENTED_PATTERN = /^\s+(?:-\s+.*|[a-zA-Z0-9_-]+\s*:.*)$/;
const HTML_COMMENT_LINE_PATTERN = /^<!--[\s\S]*?-->$/;
const DIRECTIVE_PATTERN = /^::\s*([a-zA-Z0-9_-]+)(?:\s+(.*))?$/;

function unquoteYamlValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

interface FrontmatterResult {
  readonly meta: DeckMeta;
  readonly hasExplicitDefaultLayout: boolean;
  readonly defaultLayoutLine: number;
  readonly bodyStartIndex: number;
}

function parseFrontmatter(
  lines: readonly string[],
  diagnostics: Diagnostic[],
): FrontmatterResult {
  const defaults: DeckMeta = {
    title: 'Sem título',
    author: null,
    defaultLayout: 'default.mdl',
    aspectRatio: '16:9',
    theme: 'dark',
  };

  if (lines.length < 3 || (lines[0] ?? '').trim() !== '---') {
    return {
      meta: defaults,
      hasExplicitDefaultLayout: false,
      defaultLayoutLine: 1,
      bodyStartIndex: 0,
    };
  }

  let closingIndex = -1;
  let looksLikeYaml = true;

  for (let i = 1; i < lines.length; i += 1) {
    const rawLine = lines[i] ?? '';
    const trimmed = rawLine.trim();
    if (trimmed === '---') {
      closingIndex = i;
      break;
    }
    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      continue;
    }
    if (!FRONTMATTER_KV_PATTERN.test(trimmed) && !FRONTMATTER_INDENTED_PATTERN.test(rawLine)) {
      looksLikeYaml = false;
      break;
    }
  }

  if (closingIndex === -1 || !looksLikeYaml) {
    return {
      meta: defaults,
      hasExplicitDefaultLayout: false,
      defaultLayoutLine: 1,
      bodyStartIndex: 0,
    };
  }

  let title = defaults.title;
  let author: string | null = defaults.author;
  let defaultLayout = defaults.defaultLayout;
  let aspectRatio: AspectRatio = defaults.aspectRatio;
  let theme: DeckTheme = defaults.theme;
  let palette: string | undefined;
  let hasExplicitDefaultLayout = false;
  let defaultLayoutLine = 1;

  for (let i = 1; i < closingIndex; i += 1) {
    const lineNum = i + 1;
    const trimmed = (lines[i] ?? '').trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      continue;
    }
    const kvMatch = FRONTMATTER_KV_PATTERN.exec(trimmed);
    if (!kvMatch) {
      continue;
    }
    const key = (kvMatch[1] ?? '').toLowerCase();
    const value = unquoteYamlValue(kvMatch[2] ?? '');

    switch (key) {
      case 'title': {
        if (value.length > 0) {
          title = value;
        }
        break;
      }
      case 'author': {
        author = value.length > 0 ? value : null;
        break;
      }
      case 'default_layout': {
        if (value.length > 0) {
          defaultLayout = value;
          hasExplicitDefaultLayout = true;
          defaultLayoutLine = lineNum;
        }
        break;
      }
      case 'aspect_ratio': {
        if (value === '16:9' || value === '4:3') {
          aspectRatio = value;
        } else {
          diagnostics.push({
            severity: 'warning',
            code: 'INVALID_FRONTMATTER',
            slideIndex: null,
            line: lineNum,
            message: `aspect_ratio inválido: "${value}". Use "16:9" ou "4:3".`,
          });
        }
        break;
      }
      case 'theme': {
        if (value === 'dark' || value === 'light') {
          theme = value;
        } else {
          diagnostics.push({
            severity: 'warning',
            code: 'INVALID_FRONTMATTER',
            slideIndex: null,
            line: lineNum,
            message: `theme inválido: "${value}". Use "dark" ou "light".`,
          });
        }
        break;
      }
      case 'palette': {
        if (value.length > 0) {
          palette = value.toLowerCase();
        }
        break;
      }
      default: {
        // Chaves extras de frontmatter são ignoradas sem erro para retrocompatibilidade
        break;
      }
    }
  }

  return {
    meta: {
      title,
      author,
      defaultLayout,
      aspectRatio,
      theme,
      ...(palette ? { palette } : {}),
    },
    hasExplicitDefaultLayout,
    defaultLayoutLine,
    bodyStartIndex: closingIndex + 1,
  };
}

function splitSlides(lines: readonly NumberedLine[]): readonly (readonly NumberedLine[])[] {
  const slides: NumberedLine[][] = [];
  let current: NumberedLine[] = [];
  let activeFenceChar: string | null = null;
  let activeFenceLen = 0;

  for (const entry of lines) {
    const trimmed = entry.text.trim();

    if (activeFenceChar !== null) {
      current.push(entry);
      const isClosing =
        trimmed.length >= activeFenceLen &&
        [...trimmed].every((ch) => ch === activeFenceChar);
      if (isClosing) {
        activeFenceChar = null;
        activeFenceLen = 0;
      }
      continue;
    }

    const fenceMatch = FENCE_TOGGLE_PATTERN.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '```';
      activeFenceChar = marker[0] ?? '`';
      activeFenceLen = marker.length;
      current.push(entry);
      continue;
    }

    if (trimmed === '---') {
      slides.push(current);
      current = [];
      continue;
    }

    current.push(entry);
  }

  slides.push(current);

  // Remove slides completamente vazios gerados apenas por linhas em branco antes/depois do frontmatter
  const nonEmpty = slides.filter((slide) =>
    slide.some((entry) => entry.text.trim().length > 0),
  );
  return nonEmpty;
}

export function compileDeck(
  mdxSource: string,
  options: CompileDeckOptions = {},
): DeckDocument {
  const diagnostics: Diagnostic[] = [];
  const rawLines = mdxSource.replace(/\r\n/g, '\n').split('\n');

  const frontmatter = parseFrontmatter(rawLines, diagnostics);
  const bodyLines: NumberedLine[] = [];
  for (let i = frontmatter.bodyStartIndex; i < rawLines.length; i += 1) {
    bodyLines.push({ line: i + 1, text: rawLines[i] ?? '' });
  }

  const registry: Record<string, LsdLayout> = {
    ...(options.includeBuiltins === false ? {} : getBuiltinLayouts()),
    ...(options.layouts ?? {}),
  };

  const rawSlides = splitSlides(bodyLines);
  const slides: SlideNode[] = [];

  for (let slideIndex = 0; slideIndex < rawSlides.length; slideIndex += 1) {
    const slideLines = rawSlides[slideIndex] ?? [];
    let slideOverrideLayout: string | null = null;
    let slideOverrideLine = slideLines[0]?.line ?? 1;

    let currentTarget: string = 'default';
    let inNotes = false;
    const notesLines: string[] = [];
    const blockBuckets = new Map<string, NumberedLine[]>();
    const blockDeclarationLine = new Map<string, number>();

    let activeFenceChar: string | null = null;
    let activeFenceLen = 0;

    for (const entry of slideLines) {
      const trimmed = entry.text.trim();

      if (activeFenceChar !== null) {
        if (inNotes) {
          notesLines.push(entry.text);
        } else {
          const bucket = blockBuckets.get(currentTarget) ?? [];
          bucket.push(entry);
          blockBuckets.set(currentTarget, bucket);
        }
        const isClosing =
          trimmed.length >= activeFenceLen &&
          [...trimmed].every((ch) => ch === activeFenceChar);
        if (isClosing) {
          activeFenceChar = null;
          activeFenceLen = 0;
        }
        continue;
      }

      const fenceMatch = FENCE_TOGGLE_PATTERN.exec(trimmed);
      if (fenceMatch) {
        const marker = fenceMatch[1] ?? '```';
        activeFenceChar = marker[0] ?? '`';
        activeFenceLen = marker.length;
        if (inNotes) {
          notesLines.push(entry.text);
        } else {
          const bucket = blockBuckets.get(currentTarget) ?? [];
          if (!blockDeclarationLine.has(currentTarget)) {
            blockDeclarationLine.set(currentTarget, entry.line);
          }
          bucket.push(entry);
          blockBuckets.set(currentTarget, bucket);
        }
        continue;
      }

      const directiveMatch = DIRECTIVE_PATTERN.exec(trimmed);
      if (directiveMatch) {
        const directive = directiveMatch[1] ?? '';
        const arg = (directiveMatch[2] ?? '').trim();

        if (directive === 'layout' || directive === 'template') {
          if (arg.length > 0) {
            slideOverrideLayout = arg;
            slideOverrideLine = entry.line;
          }
          continue;
        }

        if (directive === 'notes') {
          inNotes = true;
          if (arg.length > 0) {
            notesLines.push(arg);
          }
          continue;
        }

        inNotes = false;
        currentTarget = directive;
        if (!blockDeclarationLine.has(currentTarget)) {
          blockDeclarationLine.set(currentTarget, entry.line);
        }
        if (!blockBuckets.has(currentTarget)) {
          blockBuckets.set(currentTarget, []);
        }
        if (arg.length > 0) {
          blockBuckets.get(currentTarget)?.push({ line: entry.line, text: arg });
        }
        continue;
      }

      if (inNotes) {
        notesLines.push(entry.text);
        continue;
      }

      if (HTML_COMMENT_LINE_PATTERN.test(trimmed)) {
        continue;
      }

      if (trimmed.length === 0 && !blockBuckets.has(currentTarget)) {
        continue;
      }

      if (!blockDeclarationLine.has(currentTarget)) {
        blockDeclarationLine.set(currentTarget, entry.line);
      }
      const bucket = blockBuckets.get(currentTarget) ?? [];
      bucket.push(entry);
      blockBuckets.set(currentTarget, bucket);
    }

    // Resolução determinística de layout (Spec 01 §1.3 / ADR-002)
    let layoutRef: string;
    let layoutSource: LayoutSource;
    let layoutDeclLine: number;

    if (slideOverrideLayout !== null) {
      layoutRef = slideOverrideLayout;
      layoutSource = 'slide_override';
      layoutDeclLine = slideOverrideLine;
    } else if (frontmatter.hasExplicitDefaultLayout) {
      layoutRef = frontmatter.meta.defaultLayout;
      layoutSource = 'deck_default';
      layoutDeclLine = frontmatter.defaultLayoutLine;
    } else {
      layoutRef = 'default.mdl';
      layoutSource = 'fallback';
      layoutDeclLine = 1;
    }

    const blocks: Record<string, readonly BlockNode[]> = {};
    for (const [blockId, blockLines] of blockBuckets.entries()) {
      const parsed = parseMarkdownBlocks(blockLines, slideIndex, diagnostics);
      if (parsed.length > 0) {
        blocks[blockId] = parsed;
      }
    }

    const resolvedLayout = registry[layoutRef];
    if (!resolvedLayout) {
      diagnostics.push({
        severity: 'error',
        code: 'MISSING_LAYOUT',
        slideIndex,
        line: layoutDeclLine,
        message: `Layout '${layoutRef}' não encontrado na biblioteca.`,
      });
    } else {
      for (const blockId of Object.keys(blocks)) {
        if (!(blockId in resolvedLayout.quadrilaterals)) {
          diagnostics.push({
            severity: 'warning',
            code: 'ORPHAN_BLOCK',
            slideIndex,
            line: blockDeclarationLine.get(blockId) ?? layoutDeclLine,
            message: `Bloco '${blockId}' não existe no layout '${layoutRef}'.`,
          });
        }
      }
    }

    slides.push({
      index: slideIndex,
      layoutRef,
      layoutSource,
      notes: notesLines.join('\n').trim(),
      blocks,
    });
  }

  return {
    schemaVersion: '1.0',
    meta: frontmatter.meta,
    slides,
    diagnostics,
  };
}

export function serializeDeckAst(doc: DeckDocument): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}
