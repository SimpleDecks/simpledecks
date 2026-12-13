import { applySlideUpdate } from './slide-patch.js';
import type { LsdLayout, LsdQuadrilateral } from './types.js';

export interface RawSlideSection {
  readonly id: string;
  readonly content: string;
}

export interface ParsedRawSlide {
  readonly layoutDirective: string | null;
  readonly sections: readonly RawSlideSection[];
  readonly notes: string | null;
}

export interface RemapSlideResult {
  readonly slideBody: string;
  readonly remappedBlocks: number;
  readonly mergedOverflow: boolean;
}

export interface ApplySlideLayoutChangeResult {
  readonly mdx: string;
  readonly remappedBlocks: number;
  readonly mergedOverflow: boolean;
}

const DIRECTIVE_LINE_PATTERN = /^::\s*([a-zA-Z0-9_-]+)(?:\s+(.*))?$/;

/**
 * Divide um documento .mdx em frontmatter e lista de slides brutos (ignorando `---` dentro de cercas de código).
 */
export function splitMdxRawSlides(mdx: string): {
  readonly frontmatter: string;
  readonly slides: readonly string[];
} {
  const lines = mdx.replace(/\r\n/g, '\n').split('\n');

  let bodyStart = 0;
  if (lines.length >= 3 && (lines[0] ?? '').trim() === '---') {
    for (let i = 1; i < lines.length; i += 1) {
      if ((lines[i] ?? '').trim() === '---') {
        bodyStart = i + 1;
        break;
      }
    }
  }

  const frontmatter = bodyStart > 0 ? lines.slice(0, bodyStart).join('\n') : '';
  const bodyLines = lines.slice(bodyStart);

  const rawSlides: string[][] = [];
  let current: string[] = [];
  let fenceChar: string | null = null;
  let fenceLen = 0;

  for (const line of bodyLines) {
    const trimmed = line.trim();
    if (fenceChar !== null) {
      current.push(line);
      if (trimmed.length >= fenceLen && [...trimmed].every((ch) => ch === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '```';
      fenceChar = marker[0] ?? '`';
      fenceLen = marker.length;
      current.push(line);
      continue;
    }
    if (trimmed === '---') {
      rawSlides.push(current);
      current = [];
      continue;
    }
    current.push(line);
  }
  rawSlides.push(current);

  const nonEmpty = rawSlides
    .filter((s) => s.some((l) => l.trim().length > 0))
    .map((s) => s.join('\n').trim());

  return { frontmatter, slides: nonEmpty };
}

/**
 * Extrai o texto bruto do slide `slideIndex` preservando Markdown, tabelas, Mermaid e `:: notes`.
 */
export function extractSlideRawBody(mdx: string, slideIndex: number): string {
  const { slides } = splitMdxRawSlides(mdx);
  if (slides.length === 0) {
    return '';
  }
  const idx = Math.max(0, Math.min(slides.length - 1, slideIndex));
  return slides[idx] ?? '';
}

/**
 * Quebra o corpo bruto de um slide em diretiva `:: layout`, seções `:: <id>` e `:: notes`,
 * ignorando qualquer linha `::` dentro de cercas de código (como blocos Mermaid/Markdown).
 */
export function parseSlideRawSections(slideBody: string): ParsedRawSlide {
  const lines = slideBody.replace(/\r\n/g, '\n').split('\n');

  let layoutDirective: string | null = null;
  let currentId: string = 'default';
  let inNotes = false;
  let fenceChar: string | null = null;
  let fenceLen = 0;

  const sectionOrder: string[] = [];
  const sectionBuffers = new Map<string, string[]>();
  const notesLines: string[] = [];

  const pushToSection = (id: string, line: string): void => {
    if (!sectionBuffers.has(id)) {
      sectionOrder.push(id);
      sectionBuffers.set(id, []);
    }
    sectionBuffers.get(id)?.push(line);
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (fenceChar !== null) {
      if (inNotes) {
        notesLines.push(line);
      } else {
        pushToSection(currentId, line);
      }
      if (trimmed.length >= fenceLen && [...trimmed].every((ch) => ch === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }

    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '```';
      fenceChar = marker[0] ?? '`';
      fenceLen = marker.length;
      if (inNotes) {
        notesLines.push(line);
      } else {
        pushToSection(currentId, line);
      }
      continue;
    }

    const dirMatch = DIRECTIVE_LINE_PATTERN.exec(trimmed);
    if (dirMatch) {
      const directive = dirMatch[1] ?? '';
      const arg = (dirMatch[2] ?? '').trim();
      const lower = directive.toLowerCase();

      if (lower === 'layout' || lower === 'template') {
        if (arg.length > 0) {
          layoutDirective = arg;
        }
        continue;
      }

      if (lower === 'notes') {
        inNotes = true;
        if (arg.length > 0) {
          notesLines.push(arg);
        }
        continue;
      }

      inNotes = false;
      currentId = directive;
      if (!sectionBuffers.has(currentId)) {
        sectionOrder.push(currentId);
        sectionBuffers.set(currentId, []);
      }
      if (arg.length > 0) {
        sectionBuffers.get(currentId)?.push(arg);
      }
      continue;
    }

    if (inNotes) {
      notesLines.push(line);
    } else if (trimmed.length > 0 || sectionBuffers.has(currentId)) {
      pushToSection(currentId, line);
    }
  }

  const sections: RawSlideSection[] = [];
  for (const id of sectionOrder) {
    const joined = (sectionBuffers.get(id) ?? []).join('\n').trim();
    if (joined.length > 0) {
      sections.push({ id, content: joined });
    }
  }

  const joinedNotes = notesLines.join('\n').trim();
  return {
    layoutDirective,
    sections,
    notes: joinedNotes.length > 0 ? joinedNotes : null,
  };
}

function sortQuadsInReadingOrder(layout: LsdLayout): readonly LsdQuadrilateral[] {
  return Object.values(layout.quadrilaterals).sort((a, b) => {
    if (a.minRow !== b.minRow) {
      return a.minRow - b.minRow;
    }
    return a.minCol - b.minCol;
  });
}

function splitLeadingHeading(markdown: string): {
  readonly heading: string | null;
  readonly rest: string;
} {
  const lines = markdown.split('\n');
  let firstNonEmpty = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if ((lines[i] ?? '').trim().length > 0) {
      firstNonEmpty = i;
      break;
    }
  }
  if (firstNonEmpty < 0) {
    return { heading: null, rest: '' };
  }
  const firstLine = (lines[firstNonEmpty] ?? '').trim();
  if (/^#{1,2}\s+.+/.test(firstLine)) {
    const rest = lines
      .slice(firstNonEmpty + 1)
      .join('\n')
      .trim();
    return { heading: firstLine, rest };
  }
  return { heading: null, rest: markdown.trim() };
}

function appendContent(target: Map<string, string[]>, slotId: string, content: string): void {
  const trimmed = content.trim();
  if (trimmed.length === 0) {
    return;
  }
  const list = target.get(slotId) ?? [];
  list.push(trimmed);
  target.set(slotId, list);
}

/**
 * Remapeia organicamente o conteúdo de um slide bruto para `targetLayout` sem perder informação:
 * - Preserva blocos com mesmo ID (`t -> t`, `a -> a`, `b -> b`).
 * - Converte `default` <-> layouts estruturados extraindo o `# título` inicial para `:: t`.
 * - Mapeia equivalentes semânticos (`m` para Mermaid, `s` para subtítulo/corpo) e mescla
 *   eventuais blocos excedentes no último slot de conteúdo do layout destino.
 */
export function remapSlideBodyToLayout(
  slideBody: string,
  targetLayout: LsdLayout,
  options: { readonly keepExplicitLayoutDirective?: boolean } = {},
): RemapSlideResult {
  const parsed = parseSlideRawSections(slideBody);
  const orderedQuads = sortQuadsInReadingOrder(targetLayout);
  const validIds = orderedQuads.map((q) => q.id);
  const validSet = new Set(validIds);

  if (validIds.length === 0) {
    return { slideBody: slideBody.trim(), remappedBlocks: 0, mergedOverflow: false };
  }

  const targetBuckets = new Map<string, string[]>();
  let remappedBlocks = 0;
  let mergedOverflow = false;

  const isSingleDefaultLayout = validIds.length === 1 && validSet.has('default');

  if (isSingleDefaultLayout) {
    // Reúne todas as seções na ordem natural em `:: default`
    for (const sec of parsed.sections) {
      if (sec.id !== 'default') {
        remappedBlocks += 1;
      }
      appendContent(targetBuckets, 'default', sec.content);
    }
  } else {
    const hasTitleSlot = validSet.has('t');
    const bodySlots = validIds.filter((id) => id !== 't');
    const fallbackBodySlot = bodySlots[bodySlots.length - 1] ?? validIds[validIds.length - 1] ?? 'default';

    // Pré-processa `default`: se o destino tem `t` e não há seção `t`, promove o `# Título` inicial
    const workingSections: RawSlideSection[] = [];
    const hasExplicitTitle = parsed.sections.some((s) => s.id === 't');
    for (const sec of parsed.sections) {
      if (sec.id === 'default' && !validSet.has('default') && hasTitleSlot && !hasExplicitTitle) {
        const split = splitLeadingHeading(sec.content);
        if (split.heading) {
          workingSections.push({ id: 't', content: split.heading });
          remappedBlocks += 1;
          if (split.rest.length > 0) {
            workingSections.push({ id: 'default', content: split.rest });
          }
          continue;
        }
      }
      workingSections.push(sec);
    }

    const orphanSections: RawSlideSection[] = [];
    for (const sec of workingSections) {
      if (validSet.has(sec.id)) {
        appendContent(targetBuckets, sec.id, sec.content);
      } else {
        orphanSections.push(sec);
      }
    }

    const pickFirstEmpty = (candidates: readonly string[]): string | null => {
      for (const id of candidates) {
        if ((targetBuckets.get(id)?.length ?? 0) === 0) {
          return id;
        }
      }
      return null;
    };

    for (const orphan of orphanSections) {
      remappedBlocks += 1;
      const hasMermaid = /```mermaid/i.test(orphan.content);

      let chosenSlot: string | null = null;
      if (hasMermaid && validSet.has('m') && (targetBuckets.get('m')?.length ?? 0) === 0) {
        chosenSlot = 'm';
      } else if (orphan.id === 't') {
        chosenSlot = pickFirstEmpty([validIds[0] ?? fallbackBodySlot, ...bodySlots]);
      } else if (orphan.id === 'm') {
        const preferred = ['m', 'b', 'a', ...bodySlots].filter((id) => validSet.has(id));
        chosenSlot = pickFirstEmpty(preferred);
      } else if (orphan.id === 's') {
        const preferred = ['s', 'a', ...bodySlots].filter((id) => validSet.has(id));
        chosenSlot = pickFirstEmpty(preferred);
      } else {
        chosenSlot = pickFirstEmpty(bodySlots);
      }

      if (!chosenSlot) {
        chosenSlot = fallbackBodySlot;
        if ((targetBuckets.get(chosenSlot)?.length ?? 0) > 0) {
          mergedOverflow = true;
        }
      }

      appendContent(targetBuckets, chosenSlot, orphan.content);
    }
  }

  const outParts: string[] = [];
  if (options.keepExplicitLayoutDirective !== false) {
    outParts.push(`:: layout ${targetLayout.name}`);
  }

  for (const id of validIds) {
    const entries = targetBuckets.get(id);
    if (!entries || entries.length === 0) {
      continue;
    }
    outParts.push(`:: ${id}\n${entries.join('\n\n')}`);
  }

  if (parsed.notes) {
    outParts.push(`:: notes\n${parsed.notes}`);
  }

  return {
    slideBody: outParts.join('\n\n').trim(),
    remappedBlocks,
    mergedOverflow,
  };
}

/**
 * Aplica a troca de layout diretamente em um slide específico do `.mdx`,
 * remapeando automaticamente os blocos para o novo layout sem perder conteúdo.
 */
export function applySlideLayoutChange(
  mdx: string,
  slideIndex: number,
  targetLayout: LsdLayout,
): ApplySlideLayoutChangeResult {
  const rawSlide = extractSlideRawBody(mdx, slideIndex);
  const remapped = remapSlideBodyToLayout(rawSlide, targetLayout, {
    keepExplicitLayoutDirective: true,
  });
  const nextMdx = applySlideUpdate(mdx, slideIndex, remapped.slideBody);
  return {
    mdx: nextMdx,
    remappedBlocks: remapped.remappedBlocks,
    mergedOverflow: remapped.mergedOverflow,
  };
}
