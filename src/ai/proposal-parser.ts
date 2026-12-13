import {
  applySlideUpdate,
  compileDeck,
  parseLsd,
  type Diagnostic,
  type LsdLayout,
} from '../domain/index.js';

export { applySlideUpdate };

export type AIProposalActionType =
  | 'create_deck'
  | 'replace_deck'
  | 'update_slide'
  | 'propose_layout';

export interface AIProposal {
  readonly action: AIProposalActionType;
  readonly targetName?: string;
  readonly content: string;
  readonly diagnostics: readonly Diagnostic[];
  readonly hasErrors: boolean;
}

export interface ParsedAIResponse {
  readonly explanation: string;
  readonly proposals: readonly AIProposal[];
}

export interface LineDiffSummary {
  readonly added: number;
  readonly removed: number;
  readonly unchanged: number;
}

const ACTION_OPEN_PATTERN =
  /^(`{3,})simpledeck-action:(create_deck|replace_deck|update_slide|propose_layout)(?::([^\s`]+))?\s*$/;

const GENERIC_FENCE_OPEN_PATTERN = /^(`{3,})(mdx|markdown|md|mdl|lsd)\s*$/i;

function looksLikeMdxDeck(content: string): boolean {
  const hasFrontmatter = /^---\s*\n[\s\S]*?\n---/m.test(content);
  const hasSlideSep = /^\s*---\s*$/m.test(content);
  const hasDirective = /^\s*::\s*[a-zA-Z0-9_-]+/m.test(content);
  return hasFrontmatter || hasDirective || (hasSlideSep && /^#\s+/m.test(content));
}

function looksLikeLsdLayout(content: string): boolean {
  return /^\s*\[[^\]]+\]\s*$/m.test(content);
}

function hasUpcomingMdxContinuation(lines: readonly string[], fromIndex: number): boolean {
  let sawClosingFenceAhead = false;
  let sawMdxMarkerAhead = false;

  for (let j = fromIndex; j < lines.length; j += 1) {
    const t = (lines[j] ?? '').trim();
    if (/^`{3,}\s*$/.test(t)) {
      sawClosingFenceAhead = true;
      break;
    }
    if (
      t === '---' ||
      /^::\s*[a-zA-Z0-9_-]+/.test(t) ||
      /^`{3,}[a-zA-Z0-9_-]+/.test(t)
    ) {
      sawMdxMarkerAhead = true;
    }
  }
  return sawMdxMarkerAhead && sawClosingFenceAhead;
}

function balanceTrailingFences(content: string): string {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let insideFence = false;
  let lastFenceIndex = -1;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const trimmed = (lines[idx] ?? '').trim();
    const fenceMatch = /^(`{3,})(.*)$/.exec(trimmed);
    if (!fenceMatch) {
      continue;
    }
    const after = (fenceMatch[2] ?? '').trim();
    if (!insideFence) {
      insideFence = true;
      lastFenceIndex = idx;
    } else if (after.length === 0) {
      insideFence = false;
    }
  }

  // Se sobrou um ``` solto no fim que abriu uma cerca falsa sem conteúdo útil, remova-o
  if (insideFence && lastFenceIndex >= 0) {
    const tailAfter = lines.slice(lastFenceIndex + 1).join('').trim();
    if (tailAfter.length === 0) {
      lines.splice(lastFenceIndex, 1);
    } else {
      lines.push('```');
    }
  }

  return lines.join('\n').trim();
}

export function computeLineDiffSummary(before: string, after: string): LineDiffSummary {
  const beforeLines = before.replace(/\r\n/g, '\n').split('\n');
  const afterLines = after.replace(/\r\n/g, '\n').split('\n');
  const beforeSet = new Map<string, number>();

  for (const line of beforeLines) {
    beforeSet.set(line, (beforeSet.get(line) ?? 0) + 1);
  }

  let unchanged = 0;
  let added = 0;
  for (const line of afterLines) {
    const count = beforeSet.get(line) ?? 0;
    if (count > 0) {
      unchanged += 1;
      beforeSet.set(line, count - 1);
    } else {
      added += 1;
    }
  }

  const removed = Math.max(0, beforeLines.length - unchanged);
  return { added, removed, unchanged };
}

export function extractAndValidateAIProposals(
  rawResponse: string,
  context: {
    readonly currentDeckMdx: string;
    readonly activeSlideIndex: number;
    readonly layouts: Readonly<Record<string, LsdLayout>>;
  },
): ParsedAIResponse {
  const lines = rawResponse.replace(/\r\n/g, '\n').split('\n');
  const explanationLines: string[] = [];
  const proposals: AIProposal[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmedLine = line.trim();
    const actionMatch = ACTION_OPEN_PATTERN.exec(trimmedLine);
    const genericMatch = actionMatch ? null : GENERIC_FENCE_OPEN_PATTERN.exec(trimmedLine);

    if (!actionMatch && !genericMatch) {
      explanationLines.push(line);
      i += 1;
      continue;
    }

    const fenceLen = (actionMatch?.[1] ?? genericMatch?.[1] ?? '```').length;
    const explicitAction = actionMatch ? (actionMatch[2] as AIProposalActionType) : null;
    const targetName = actionMatch?.[3];
    const genericLang = (genericMatch?.[2] ?? '').toLowerCase();

    const bodyLines: string[] = [];
    let nestedFenceDepth = 0;
    i += 1;

    while (i < lines.length) {
      const candidate = lines[i] ?? '';
      const trimmed = candidate.trim();

      const backtickMatch = /^(`{3,})(.*)$/.exec(trimmed);
      if (backtickMatch) {
        const ticksLen = (backtickMatch[1] ?? '').length;
        const afterTicks = (backtickMatch[2] ?? '').trim();

        if (afterTicks.length > 0) {
          // Abertura de bloco interno (ex: ```mermaid ou ```ts)
          nestedFenceDepth += 1;
          bodyLines.push(candidate);
          i += 1;
          continue;
        }
        if (ticksLen >= fenceLen && nestedFenceDepth === 0) {
          // Se abriu com 3 crases mas ainda ha slides/blocos .mdx antes de outro fechamento,
          // era uma cerca extra ou fechamento interno — nao encerra a apresentacao antes da hora
          const isDeckLike =
            explicitAction === 'create_deck' ||
            explicitAction === 'replace_deck' ||
            explicitAction === 'update_slide' ||
            genericLang === 'mdx' ||
            genericLang === 'markdown' ||
            genericLang === 'md';
          if (fenceLen === 3 && isDeckLike && hasUpcomingMdxContinuation(lines, i + 1)) {
            i += 1;
            continue;
          }
          i += 1;
          break;
        }
        if (nestedFenceDepth > 0) {
          nestedFenceDepth -= 1;
          bodyLines.push(candidate);
          i += 1;
          continue;
        }
      }

      bodyLines.push(candidate);
      i += 1;
    }

    const rawContent = bodyLines.join('\n').trim();
    if (rawContent.length === 0) {
      continue;
    }

    let action: AIProposalActionType | null = explicitAction;
    if (!action) {
      if ((genericLang === 'mdl' || genericLang === 'lsd') && looksLikeLsdLayout(rawContent)) {
        action = 'propose_layout';
      } else if (
        (genericLang === 'mdx' || genericLang === 'markdown' || genericLang === 'md') &&
        looksLikeMdxDeck(rawContent)
      ) {
        action = 'replace_deck';
      }
    }

    if (!action) {
      // Era apenas um bloco de código/exemplo normal na explicação
      explanationLines.push(line, ...bodyLines, '```');
      continue;
    }

    const content = action === 'propose_layout' ? rawContent : balanceTrailingFences(rawContent);

    let diagnostics: readonly Diagnostic[] = [];
    if (action === 'propose_layout') {
      const parsedLayout = parseLsd(content, targetName ?? 'proposta.mdl');
      diagnostics = parsedLayout.diagnostics;
    } else if (action === 'replace_deck' || action === 'create_deck') {
      const compiled = compileDeck(content, {
        layouts: context.layouts,
        includeBuiltins: false,
      });
      diagnostics = compiled.diagnostics;
    } else {
      const mergedMdx = applySlideUpdate(
        context.currentDeckMdx,
        context.activeSlideIndex,
        content,
      );
      const compiled = compileDeck(mergedMdx, {
        layouts: context.layouts,
        includeBuiltins: false,
      });
      diagnostics = compiled.diagnostics;
    }

    const hasErrors = diagnostics.some((d) => d.severity === 'error');
    proposals.push({
      action,
      ...(targetName ? { targetName } : {}),
      content,
      diagnostics,
      hasErrors,
    });
  }

  return {
    explanation: explanationLines.join('\n').trim(),
    proposals,
  };
}
