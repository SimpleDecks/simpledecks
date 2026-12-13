import { randomUUID } from 'node:crypto';
import {
  AIBudgetGuard,
  BudgetExceededError,
  calculateCostUsd,
  estimateTokensFromText,
  type TokenUsage,
} from './budget.js';
import type { AIMediaGateway } from './media-search.js';
import {
  buildStaticSystemPrompt,
  buildTurnContextMessage,
  type EditorialMode,
} from './prompts.js';
import type { ReferenceDirectoryManager } from './reference-dirs.js';
import {
  executeToolCall,
  TOOL_DEFINITIONS,
  type ExternalDeckContextAccessor,
  type ToolDefinition,
  type ToolExecutionContext,
  type ValidatedProposalPayload,
} from './tools.js';

export interface ProviderToolCall {
  readonly id: string;
  readonly name: string;
  readonly argumentsJson: string;
}

export type ProviderMessage =
  | { readonly role: 'system'; readonly content: string }
  | { readonly role: 'user'; readonly content: string }
  | {
      readonly role: 'assistant';
      readonly content: string | null;
      readonly tool_calls?: readonly {
        readonly id: string;
        readonly type: 'function';
        readonly function: { readonly name: string; readonly arguments: string };
      }[];
    }
  | { readonly role: 'tool'; readonly tool_call_id: string; readonly content: string };

export type ProviderTurnEvent =
  | { readonly type: 'token'; readonly delta: string }
  | {
      readonly type: 'turn_end';
      readonly content: string;
      readonly toolCalls: readonly ProviderToolCall[];
      readonly finishReason?: string;
      readonly hadReasoning?: boolean;
      readonly usage?: TokenUsage;
    };

export interface ProviderTurnRequest {
  readonly messages: readonly ProviderMessage[];
  readonly tools?: readonly ToolDefinition[];
  readonly toolChoice?: 'auto' | 'none' | 'required';
  readonly maxTokens: number;
  readonly temperature: number;
  readonly signal?: AbortSignal;
}

export interface AITurnProvider {
  readonly name: string;
  readonly model: string;
  streamTurn(request: ProviderTurnRequest): AsyncIterable<ProviderTurnEvent>;
}

export interface HarnessChatInput {
  readonly messages: readonly { readonly role: 'user' | 'assistant'; readonly content: string }[];
  readonly editorialMode?: EditorialMode;
  readonly currentDeckName?: string;
  readonly currentDeckMdx: string;
  readonly activeSlideIndex: number;
  readonly availableLayouts: readonly string[];
  readonly layoutSpecs?: readonly { readonly name: string; readonly blocks: readonly string[] }[];
  readonly layoutSources?: Readonly<Record<string, string>>;
  readonly workspaceDecks?: Readonly<Record<string, string>>;
}

export interface HarnessCheckpointPayload {
  readonly checkpointId: string;
  readonly cyclesCompleted: number;
  readonly nextCycles: number;
  readonly spentUsd: number;
  readonly estimatedRemainingPercent: number;
  readonly estimatedRemainingUsd: number | null;
  readonly summary: string;
}

export interface PausedLoopState {
  readonly conversation: readonly ProviderMessage[];
  readonly stagedLayoutSources: Readonly<Record<string, string>>;
  readonly lastUserPrompt: string;
  readonly cumulativeRounds: number;
  readonly cumulativePromptTokens: number;
  readonly cumulativeCompletionTokens: number;
  readonly cumulativeCostUsd: number;
  readonly deliveredProposal: boolean;
  readonly deliveredProposalsCount: number;
  readonly fitRepairsUsed: number;
  readonly nudgedOnce: boolean;
}

export type HarnessStreamEvent =
  | {
      readonly type: 'tool';
      readonly name: string;
      readonly status: 'running' | 'ok' | 'repair';
      readonly summary: string;
    }
  | { readonly type: 'reset' }
  | { readonly type: 'token'; readonly delta: string }
  | { readonly type: 'proposal'; readonly proposal: ValidatedProposalPayload }
  | {
      readonly type: 'checkpoint';
      readonly checkpoint: HarnessCheckpointPayload;
      readonly pausedState: PausedLoopState;
    }
  | {
      readonly type: 'usage';
      readonly promptTokens: number;
      readonly completionTokens: number;
      readonly totalTokens: number;
      readonly estimatedCostUsd: number;
      readonly rounds: number;
    }
  | { readonly type: 'done' };

export const DEFAULT_CHECKPOINT_INTERVAL = 10;
const MAX_TOOL_OUTPUT_CHARS = 36_000;
const PRUNE_THRESHOLD_CHARS = 180_000;
const PRUNE_KEEP_RECENT_TOOL_RETURNS = 6;
const DEFAULT_MAX_TOKENS = 16_384;
const DEFAULT_TEMPERATURE = 0.35;
const CHECKPOINT_TTL_MS = 30 * 60 * 1000;
const MAX_STORED_CHECKPOINTS = 24;

const READ_ONLY_LOOP_GUARD_TOOLS = new Set<string>([
  'analisar_apresentacao_externa',
  'ler_deck',
  'ler_layout',
  'listar_workspace',
  'listar_referencias',
  'ler_referencia',
]);

function canonicalizeReadCallKey(name: string, args: unknown): string {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    return `${name}:${JSON.stringify(args)}`;
  }
  const obj = args as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(obj).sort()) {
    sorted[k] = obj[k];
  }
  return `${name}:${JSON.stringify(sorted)}`;
}

export class AICheckpointStore {
  private readonly entries = new Map<
    string,
    { readonly ownerId: string; readonly state: PausedLoopState; readonly createdAtMs: number }
  >();

  private prune(nowMs: number): void {
    for (const [id, entry] of this.entries) {
      if (nowMs - entry.createdAtMs > CHECKPOINT_TTL_MS) {
        this.entries.delete(id);
      }
    }
    while (this.entries.size > MAX_STORED_CHECKPOINTS) {
      const oldestKey = this.entries.keys().next().value;
      if (typeof oldestKey === 'string') {
        this.entries.delete(oldestKey);
      } else {
        break;
      }
    }
  }

  public save(ownerId: string, checkpointId: string, state: PausedLoopState): void {
    const nowMs = Date.now();
    this.prune(nowMs);
    this.entries.set(checkpointId, { ownerId, state, createdAtMs: nowMs });
  }

  public consume(ownerId: string, checkpointId: string): PausedLoopState | null {
    const nowMs = Date.now();
    this.prune(nowMs);
    const entry = this.entries.get(checkpointId);
    if (!entry || entry.ownerId !== ownerId) {
      return null;
    }
    this.entries.delete(checkpointId);
    return entry.state;
  }

  public discard(ownerId: string, checkpointId: string): void {
    const entry = this.entries.get(checkpointId);
    if (entry && entry.ownerId === ownerId) {
      this.entries.delete(checkpointId);
    }
  }
}

/**
 * Projeta o custo restante com base no gasto real até agora e no percentual restante estimado.
 */
export function projectRemainingCostUsd(
  spentUsd: number,
  remainingPercent: number,
): number | null {
  const clampedRemaining = Math.max(0, Math.min(100, remainingPercent));
  if (clampedRemaining === 0) {
    return 0;
  }
  const completedPercent = 100 - clampedRemaining;
  if (completedPercent < 5 || !Number.isFinite(spentUsd) || spentUsd <= 0) {
    return null;
  }
  return Number((spentUsd * (clampedRemaining / completedPercent)).toFixed(6));
}

/**
 * Interpreta a resposta de status do checkpoint (JSON preferencial ou texto livre como fallback).
 */
export function parseCheckpointEstimate(rawText: string): {
  readonly remainingPercent: number;
  readonly summary: string;
} {
  const cleaned = stripLeakedDsml(rawText).trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      const rawPct = Number(parsed['remainingPercent']);
      const rawSummary = typeof parsed['summary'] === 'string' ? parsed['summary'].trim() : '';
      if (Number.isFinite(rawPct)) {
        return {
          remainingPercent: Math.max(1, Math.min(99, Math.round(rawPct))),
          summary:
            rawSummary ||
            'Ciclo de checkpoint concluído. Confirme para autorizar mais ciclos de trabalho.',
        };
      }
    } catch {
      // cai para extração textual abaixo
    }
  }

  const pctMatch = cleaned.match(/(\d{1,3})\s*%/);
  const extractedPct = pctMatch ? Number(pctMatch[1]) : 35;
  const safePct = Number.isFinite(extractedPct)
    ? Math.max(1, Math.min(99, Math.round(extractedPct)))
    : 35;
  const plainSummary =
    cleaned.replace(/```json|```/gi, '').trim().slice(0, 420) ||
    'Ciclo de checkpoint concluído. Confirme para continuar de onde parei.';
  return { remainingPercent: safePct, summary: plainSummary };
}

const DSML_START_PATTERN = /<[｜|]DSML[｜|]/i;
const DSML_BLOCK_PATTERN =
  /<[｜|]DSML[｜|]\s*(?:function_)?calls>[\s\S]*?(?:<\/[｜|]DSML[｜|]\s*(?:function_)?calls>|$)/gi;
const DSML_LOOSE_TAG_PATTERN = /<\/?[｜|]DSML[｜|][^>]*>/gi;
const DSML_INVOKE_PATTERN =
  /<[｜|]DSML[｜|]\s*invoke\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/[｜|]DSML[｜|]\s*invoke>/gi;
const DSML_PARAM_PATTERN =
  /<[｜|]DSML[｜|]\s*parameter\s+name="([^"]+)"(?:\s+string="(true|false)")?[^>]*>([\s\S]*?)<\/[｜|]DSML[｜|]\s*parameter>/gi;

/**
 * Remove marcações nativas `<｜DSML｜...>` eventualmente vazadas no texto por modelos DeepSeek.
 */
export function stripLeakedDsml(text: string): string {
  if (!DSML_START_PATTERN.test(text)) {
    return text;
  }
  return text.replace(DSML_BLOCK_PATTERN, '').replace(DSML_LOOSE_TAG_PATTERN, '').trim();
}

/**
 * Recupera chamadas de ferramenta vazadas em formato `<｜DSML｜ invoke ...>` no texto do modelo,
 * permitindo ao harness executá-las normalmente sem expor XML cru ao usuário.
 */
export function extractLeakedDsmlToolCalls(text: string): ProviderToolCall[] {
  if (!DSML_START_PATTERN.test(text)) {
    return [];
  }
  const calls: ProviderToolCall[] = [];
  let idx = 0;
  for (const invokeMatch of text.matchAll(DSML_INVOKE_PATTERN)) {
    const name = invokeMatch[1]?.trim() ?? '';
    const body = invokeMatch[2] ?? '';
    if (!name) {
      continue;
    }
    const args: Record<string, unknown> = {};
    for (const paramMatch of body.matchAll(DSML_PARAM_PATTERN)) {
      const paramName = paramMatch[1]?.trim() ?? '';
      const isStringFlag = paramMatch[2];
      const rawValue = paramMatch[3] ?? '';
      if (!paramName) {
        continue;
      }
      if (isStringFlag === 'false') {
        try {
          args[paramName] = JSON.parse(rawValue.trim());
        } catch {
          args[paramName] = rawValue.trim();
        }
      } else {
        args[paramName] = rawValue;
      }
    }
    calls.push({
      id: `dsml_recovered_${idx}`,
      name,
      argumentsJson: JSON.stringify(args),
    });
    idx += 1;
  }
  return calls;
}

const ACTION_INTENT_PATTERN =
  /\b(crie|criar|gere|gerar|faça|fazer|monte|montar|estruture|estruturar|elabore|elaborar|reestruture|melhore|edite|editar|altere|alterar|atualize|atualizar|refaça|converta|converter|recrie|recriar|importe|importar|create|generate|build|make|draft|rewrite|update|edit|design|convert|recreate|import)\b[\s\S]{0,60}\b(apresenta[çc][ãa]o|deck|slide|slides|layout|mdl|mdx|pitch|aula|palestra|roteiro|presentation|pptx|pdf)\b/i;

const ACTION_INTENT_REVERSE_PATTERN =
  /\b(apresenta[çc][ãa]o|deck|slide|slides|layout|mdl|mdx|pitch|presentation)\b[\s\S]{0,40}\b(sobre|de|para|com|novo|nova|about|for|with|new)\b/i;

export function promptRequestsStudioAction(userText: string): boolean {
  const trimmed = userText.trim();
  if (trimmed.length === 0) {
    return false;
  }
  return ACTION_INTENT_PATTERN.test(trimmed) || ACTION_INTENT_REVERSE_PATTERN.test(trimmed);
}

function truncateToolOutput(output: string): string {
  if (output.length <= MAX_TOOL_OUTPUT_CHARS) {
    return output;
  }
  const hasUntrustedClose = output.includes('</untrusted_source_content>');
  const cut = output.slice(0, MAX_TOOL_OUTPUT_CHARS - 80);
  return hasUntrustedClose
    ? `${cut}\n... [truncado]\n</untrusted_source_content>"}`
    : `${cut}... [truncado]`;
}

function pruneOldToolReturns(messages: ProviderMessage[]): void {
  const totalChars = messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0);
  if (totalChars <= PRUNE_THRESHOLD_CHARS) {
    return;
  }

  const toolIndices: number[] = [];
  for (let i = 0; i < messages.length; i += 1) {
    if (messages[i]?.role === 'tool') {
      toolIndices.push(i);
    }
  }

  // Preserva os retornos de ferramenta mais recentes intactos para evitar amnésia em leituras paginadas
  const toPrune = toolIndices.slice(
    0,
    Math.max(0, toolIndices.length - PRUNE_KEEP_RECENT_TOOL_RETURNS),
  );
  for (const idx of toPrune) {
    const msg = messages[idx];
    if (msg && msg.role === 'tool' && msg.content.length > 400) {
      messages[idx] = {
        role: 'tool',
        tool_call_id: msg.tool_call_id,
        content: '{"ok":true,"pruned":true,"note":"Retorno anterior podado para economizar contexto."}',
      };
    }
  }
}

function parseToolArgsSafe(rawJson: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = rawJson.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: {} };
  }
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'JSON inválido nos argumentos da ferramenta.',
    };
  }
}

export async function* runAgentLoop(
  provider: AITurnProvider,
  input: HarnessChatInput,
  options: {
    readonly budgetGuard?: AIBudgetGuard;
    readonly signal?: AbortSignal;
    readonly maxRounds?: number;
    readonly checkpointEveryRounds?: number;
    readonly resumeState?: PausedLoopState;
    readonly mediaGateway?: AIMediaGateway;
    readonly referenceDirs?: ReferenceDirectoryManager;
    readonly externalDecks?: ExternalDeckContextAccessor;
  } = {},
): AsyncIterable<HarnessStreamEvent> {
  const budget = options.budgetGuard ?? new AIBudgetGuard();
  const useCheckpointPause =
    options.checkpointEveryRounds !== undefined || options.maxRounds === undefined;
  const batchCycles = Math.max(
    1,
    options.checkpointEveryRounds ?? options.maxRounds ?? DEFAULT_CHECKPOINT_INTERVAL,
  );
  const mode: EditorialMode = input.editorialMode ?? 'auto';

  let conversation: ProviderMessage[];
  let lastUserPrompt: string;
  let stagedLayoutSources: Record<string, string>;
  let totalPromptTokens: number;
  let totalCompletionTokens: number;
  let turnSpentUsd: number;
  let roundsExecuted: number;
  let deliveredProposal: boolean;
  let deliveredProposalsCount: number;
  let fitRepairsUsed: number;
  let nudgedOnce: boolean;

  if (options.resumeState) {
    conversation = [...options.resumeState.conversation];
    lastUserPrompt = options.resumeState.lastUserPrompt;
    stagedLayoutSources = {
      ...(input.layoutSources ?? {}),
      ...options.resumeState.stagedLayoutSources,
    };
    totalPromptTokens = options.resumeState.cumulativePromptTokens;
    totalCompletionTokens = options.resumeState.cumulativeCompletionTokens;
    turnSpentUsd = options.resumeState.cumulativeCostUsd;
    roundsExecuted = options.resumeState.cumulativeRounds;
    deliveredProposal = options.resumeState.deliveredProposal;
    deliveredProposalsCount = options.resumeState.deliveredProposalsCount;
    fitRepairsUsed = options.resumeState.fitRepairsUsed;
    nudgedOnce = options.resumeState.nudgedOnce;
  } else {
    const systemPrompt = buildStaticSystemPrompt(mode);
    const initialAssets = options.mediaGateway
      ? options.mediaGateway.listAssets().map((a) => a.assetPath)
      : [];
    const referenceDirAliases = options.referenceDirs
      ? options.referenceDirs.listDirs().map((d) => d.alias)
      : [];
    const externalDecksList = options.externalDecks
      ? options.externalDecks.list().map((d) => ({
          id: d.id,
          fileName: d.fileName,
          format: d.format,
          slideCount: d.slideCount,
          aspectRatio: d.aspectRatio,
        }))
      : [];
    const contextMessage = buildTurnContextMessage({
      ...(input.currentDeckName ? { currentDeckName: input.currentDeckName } : {}),
      currentDeckMdx: input.currentDeckMdx,
      activeSlideIndex: input.activeSlideIndex,
      availableLayouts: input.availableLayouts,
      ...(input.layoutSources ? { layoutSources: input.layoutSources } : {}),
      ...(input.layoutSpecs ? { layoutSpecs: input.layoutSpecs } : {}),
      ...(input.workspaceDecks ? { workspaceDeckNames: Object.keys(input.workspaceDecks) } : {}),
      ...(initialAssets.length > 0 ? { availableAssets: initialAssets } : {}),
      ...(referenceDirAliases.length > 0 ? { referenceDirAliases } : {}),
      ...(externalDecksList.length > 0 ? { externalDecks: externalDecksList } : {}),
    });

    conversation = [{ role: 'system', content: systemPrompt }];
    const history = input.messages;
    for (let i = 0; i < history.length; i += 1) {
      const msg = history[i];
      if (!msg) {
        continue;
      }
      const isLastUser = i === history.length - 1 && msg.role === 'user';
      // Sanitiza eventuais vazamentos <｜DSML｜...> em mensagens antigas do histórico
      // para evitar envenenamento few-shot nas rodadas seguintes.
      const sanitizedContent =
        msg.role === 'assistant'
          ? stripLeakedDsml(msg.content) || '(turno anterior interrompido)'
          : msg.content;
      conversation.push({
        role: msg.role,
        content: isLastUser
          ? `${contextMessage}\n\n[PEDIDO DO USUÁRIO]\n${sanitizedContent}`
          : sanitizedContent,
      });
    }

    lastUserPrompt = [...history].reverse().find((m) => m.role === 'user')?.content ?? '';
    stagedLayoutSources = {
      ...(input.layoutSources ?? {}),
    };
    totalPromptTokens = 0;
    totalCompletionTokens = 0;
    turnSpentUsd = 0;
    roundsExecuted = 0;
    deliveredProposal = false;
    deliveredProposalsCount = 0;
    fitRepairsUsed = 0;
    nudgedOnce = false;
  }

  const toolCtx: ToolExecutionContext = {
    currentDeckName: input.currentDeckName ?? 'deck-atual.mdx',
    currentDeckMdx: input.currentDeckMdx,
    activeSlideIndex: input.activeSlideIndex,
    layoutSources: stagedLayoutSources,
    workspaceDecks: input.workspaceDecks ?? {},
    ...(options.mediaGateway ? { mediaGateway: options.mediaGateway } : {}),
    ...(options.referenceDirs ? { referenceDirs: options.referenceDirs } : {}),
    ...(options.externalDecks ? { externalDecks: options.externalDecks } : {}),
  };

  let finalVisibleText = '';
  let pausedAtCheckpoint = false;
  let forceToolRequiredNext = false;
  let emptyOrLengthRetries = 0;
  let lastFinishReason: string | undefined;
  let lastHadReasoning = false;
  const seenReadCallToMsgId = new Map<string, string>();

  for (let batchRound = 1; batchRound <= batchCycles; batchRound += 1) {
    if (options.signal?.aborted) {
      return;
    }

    pruneOldToolReturns(conversation);

    // No modo checkpoint (padrão), todas as rodadas do lote permitem ferramentas normalmente.
    // No modo maxRounds explícito (legado/testes), a última rodada é síntese sem ferramentas.
    const isFinalSynthesisRound = !useCheckpointPause && batchRound === batchCycles;
    if (isFinalSynthesisRound && batchRound > 1) {
      conversation.push({
        role: 'user',
        content:
          'As ferramentas foram encerradas nesta rodada final. Não tente chamar ferramentas nem emitir marcações XML/DSML; apenas escreva em português um resumo claro e breve do que foi feito.',
      });
    }

    const estPromptTokens = estimateTokensFromText(
      conversation.map((m) => m.content ?? '').join('\n'),
    );
    const estRoundCost = calculateCostUsd(provider.model, {
      promptTokens: estPromptTokens,
      completionTokens: 1_500,
      totalTokens: estPromptTokens + 1_500,
    });

    budget.assertCanSpend(turnSpentUsd, estRoundCost);

    const turnReq: ProviderTurnRequest = {
      messages: conversation,
      ...(!isFinalSynthesisRound ? { tools: TOOL_DEFINITIONS } : {}),
      toolChoice: isFinalSynthesisRound
        ? 'none'
        : forceToolRequiredNext
          ? 'required'
          : 'auto',
      maxTokens: DEFAULT_MAX_TOKENS,
      temperature: DEFAULT_TEMPERATURE,
      ...(options.signal ? { signal: options.signal } : {}),
    };
    forceToolRequiredNext = false;

    let roundContent = '';
    let roundToolCalls: readonly ProviderToolCall[] = [];
    let roundUsage: TokenUsage | undefined;
    let roundFinishReason: string | undefined;
    let roundHadReasoning = false;
    let suppressedDsmlStream = false;
    let streamedAnyVisibleToken = false;

    for await (const ev of provider.streamTurn(turnReq)) {
      if (ev.type === 'token') {
        roundContent += ev.delta;
        if (!suppressedDsmlStream && DSML_START_PATTERN.test(roundContent)) {
          suppressedDsmlStream = true;
          if (streamedAnyVisibleToken) {
            yield { type: 'reset' };
            streamedAnyVisibleToken = false;
          }
          const cleanPrefix = stripLeakedDsml(roundContent);
          if (cleanPrefix.length > 0) {
            yield { type: 'token', delta: cleanPrefix };
            streamedAnyVisibleToken = true;
          }
          continue;
        }
        if (!suppressedDsmlStream) {
          yield { type: 'token', delta: ev.delta };
          streamedAnyVisibleToken = true;
        }
      } else if (ev.type === 'turn_end') {
        roundContent = ev.content;
        roundToolCalls = ev.toolCalls;
        roundUsage = ev.usage;
        roundFinishReason = ev.finishReason;
        roundHadReasoning = Boolean(ev.hadReasoning);
      }
    }

    lastFinishReason = roundFinishReason;
    lastHadReasoning = roundHadReasoning;

    // Recuperação ou limpeza de marcação `<｜DSML｜...>` vazada por modelos DeepSeek
    if (roundToolCalls.length === 0 && DSML_START_PATTERN.test(roundContent)) {
      const recoveredCalls = !isFinalSynthesisRound ? extractLeakedDsmlToolCalls(roundContent) : [];
      roundContent = stripLeakedDsml(roundContent);
      if (streamedAnyVisibleToken) {
        yield { type: 'reset' };
        streamedAnyVisibleToken = false;
      }
      if (recoveredCalls.length > 0) {
        roundToolCalls = recoveredCalls;
      } else if (roundContent.length > 0) {
        yield { type: 'token', delta: roundContent };
        streamedAnyVisibleToken = true;
      }
    }

    roundsExecuted += 1;

    const effectiveUsage: TokenUsage = roundUsage ?? {
      promptTokens: estPromptTokens,
      completionTokens: estimateTokensFromText(
        roundContent + roundToolCalls.map((t) => t.argumentsJson).join(''),
      ),
      totalTokens:
        estPromptTokens +
        estimateTokensFromText(
          roundContent + roundToolCalls.map((t) => t.argumentsJson).join(''),
        ),
    };
    const roundCostUsd = calculateCostUsd(provider.model, effectiveUsage);
    totalPromptTokens += effectiveUsage.promptTokens;
    totalCompletionTokens += effectiveUsage.completionTokens;
    turnSpentUsd += roundCostUsd;
    budget.recordSpend(roundCostUsd);

    if (roundToolCalls.length === 0) {
      const isTruncatedByLength = roundFinishReason === 'length';
      const isEmptyOutput = roundContent.trim().length === 0;
      if (
        (isTruncatedByLength || isEmptyOutput) &&
        !isFinalSynthesisRound &&
        batchRound < batchCycles &&
        emptyOrLengthRetries < 2
      ) {
        emptyOrLengthRetries += 1;
        conversation.push({
          role: 'assistant',
          content: roundContent.trim() || '(resposta interrompida sem saída utilizável)',
        });
        conversation.push({
          role: 'user',
          content: isTruncatedByLength
            ? 'Sua resposta anterior atingiu o limite de tokens (finish_reason=length) antes de finalizar a chamada de ferramenta. Seja direto e faça em etapas menores: chame agora apenas 1 ou 2 ferramentas (ex.: primeiro `propor_layout` dos layouts alterados; só na rodada seguinte chame `propor_deck`), evitando raciocínio excessivamente longo.'
            : 'Sua resposta anterior veio vazia sem chamar ferramenta nem responder. Chame agora diretamente a próxima ferramenta necessária (`propor_layout`, `propor_deck` ou `propor_slide`) ou escreva um resumo curto ao usuário.',
        });
        yield { type: 'reset' };
        continue;
      }

      const hasLegacyFence = /```simpledeck-action:/i.test(roundContent);
      if (
        !deliveredProposal &&
        !hasLegacyFence &&
        !nudgedOnce &&
        batchRound < batchCycles &&
        promptRequestsStudioAction(lastUserPrompt)
      ) {
        nudgedOnce = true;
        forceToolRequiredNext = true;
        conversation.push({ role: 'assistant', content: roundContent || '(sem proposta)' });
        conversation.push({
          role: 'user',
          content:
            'O usuário pediu uma criação ou edição no estúdio, mas nenhuma ferramenta de proposta foi chamada. Chame agora `planejar_roteiro` (para apresentação completa) ou diretamente `propor_deck` / `propor_slide` / `propor_layout`.',
        });
        yield { type: 'reset' };
        continue;
      }

      finalVisibleText = roundContent;
      break;
    }

    // Limpa eventuais rascunhos "pensando em voz alta" emitidos antes das chamadas de ferramenta
    if (streamedAnyVisibleToken || roundContent.trim().length > 0) {
      yield { type: 'reset' };
    }

    conversation.push({
      role: 'assistant',
      content: roundContent.length > 0 ? roundContent : null,
      tool_calls: roundToolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: {
          name: tc.name,
          arguments: tc.argumentsJson,
        },
      })),
    });

    for (const tc of roundToolCalls) {
      yield {
        type: 'tool',
        name: tc.name,
        status: 'running',
        summary: `executando ${tc.name}...`,
      };

      const parsedArgs = parseToolArgsSafe(tc.argumentsJson);
      if (!parsedArgs.ok) {
        yield {
          type: 'tool',
          name: tc.name,
          status: 'repair',
          summary: 'argumentos JSON inválidos — corrigindo',
        };
        conversation.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify({
            ok: false,
            error: `Argumentos JSON inválidos para ${tc.name}: ${parsedArgs.error}. Envie JSON estrito válido.`,
          }),
        });
        continue;
      }

      if (READ_ONLY_LOOP_GUARD_TOOLS.has(tc.name)) {
        const readKey = canonicalizeReadCallKey(tc.name, parsedArgs.value);
        const prevToolCallId = seenReadCallToMsgId.get(readKey);
        const prevStillInContext =
          prevToolCallId !== undefined &&
          conversation.some(
            (m) =>
              m.role === 'tool' &&
              m.tool_call_id === prevToolCallId &&
              !m.content.includes('"pruned":true'),
          );
        if (prevStillInContext) {
          yield {
            type: 'tool',
            name: tc.name,
            status: 'repair',
            summary: `leitura repetida evitada (${tc.name})`,
          };
          conversation.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify({
              ok: false,
              duplicateRead: true,
              error: `Você já chamou ${tc.name} com estes mesmos parâmetros neste turno e o retorno completo já está no histórico acima. NÃO repita esta leitura; avance para o próximo trecho ou gere agora a proposta com propor_deck / propor_layout.`,
            }),
          });
          continue;
        }
        seenReadCallToMsgId.set(readKey, tc.id);
      }

      const result = await executeToolCall(tc.name, parsedArgs.value, {
        ...toolCtx,
        allowFitRepair: fitRepairsUsed < 2,
      });
      if (result.isFitRepair) {
        fitRepairsUsed += 1;
      }
      yield {
        type: 'tool',
        name: tc.name,
        status: result.status,
        summary: result.summary,
      };

      if (result.proposal) {
        deliveredProposal = true;
        deliveredProposalsCount += 1;
        if (result.proposal.action === 'propose_layout' && result.proposal.targetName) {
          stagedLayoutSources[result.proposal.targetName] = result.proposal.content;
        }
        yield { type: 'proposal', proposal: result.proposal };
      }

      conversation.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: truncateToolOutput(result.outputJson),
      });
    }

    // Fim de um lote de N ciclos com trabalho ainda em andamento: pausa em checkpoint para autorização
    if (useCheckpointPause && batchRound === batchCycles) {
      pausedAtCheckpoint = true;
      let statusRaw = '';
      let statusUsage: TokenUsage | undefined;
      try {
        const statusMessages: ProviderMessage[] = [
          ...conversation,
          {
            role: 'user',
            content:
              `PAUSA DE CHECKPOINT após ${roundsExecuted} ciclos (custo acumulado até agora: US$ ${turnSpentUsd.toFixed(4)}). ` +
              'NÃO chame ferramentas nem emita marcações XML/DSML. ' +
              'Responda EXCLUSIVAMENTE um objeto JSON válido com exatamente duas chaves: ' +
              '{"remainingPercent": <número inteiro de 5 a 95 estimando quanto por cento da tarefa ainda falta>, "summary": "<resumo direto em português em até 2 frases dizendo o que já concluiu e o que ainda falta fazer>"}.',
          },
        ];
        for await (const ev of provider.streamTurn({
          messages: statusMessages,
          toolChoice: 'none',
          maxTokens: 400,
          temperature: 0.1,
          ...(options.signal ? { signal: options.signal } : {}),
        })) {
          if (ev.type === 'turn_end') {
            statusRaw = ev.content;
            statusUsage = ev.usage;
          }
        }
      } catch {
        // Se a síntese de status falhar, usa estimativa conservadora sem abortar o checkpoint
      }

      if (statusUsage) {
        const statusCost = calculateCostUsd(provider.model, statusUsage);
        totalPromptTokens += statusUsage.promptTokens;
        totalCompletionTokens += statusUsage.completionTokens;
        turnSpentUsd += statusCost;
        budget.recordSpend(statusCost);
      }

      const parsedStatus = parseCheckpointEstimate(statusRaw);
      const spentRounded = Number(turnSpentUsd.toFixed(6));
      const estimatedRemainingUsd = projectRemainingCostUsd(
        spentRounded,
        parsedStatus.remainingPercent,
      );
      const checkpointId = randomUUID();
      const checkpoint: HarnessCheckpointPayload = {
        checkpointId,
        cyclesCompleted: roundsExecuted,
        nextCycles: batchCycles,
        spentUsd: spentRounded,
        estimatedRemainingPercent: parsedStatus.remainingPercent,
        estimatedRemainingUsd,
        summary: parsedStatus.summary,
      };
      const pausedState: PausedLoopState = {
        conversation: [...conversation],
        stagedLayoutSources: { ...stagedLayoutSources },
        lastUserPrompt,
        cumulativeRounds: roundsExecuted,
        cumulativePromptTokens: totalPromptTokens,
        cumulativeCompletionTokens: totalCompletionTokens,
        cumulativeCostUsd: spentRounded,
        deliveredProposal,
        deliveredProposalsCount,
        fitRepairsUsed,
        nudgedOnce,
      };
      yield { type: 'checkpoint', checkpoint, pausedState };
      break;
    }
  }

  if (!pausedAtCheckpoint && finalVisibleText.trim().length === 0) {
    if (deliveredProposalsCount > 0) {
      const fallbackSummary =
        deliveredProposalsCount === 1
          ? 'Proposta validada e pronta para revisão abaixo.'
          : `${deliveredProposalsCount} propostas validadas e prontas para revisão abaixo. Você pode aplicar todas de uma vez ou decidir item a item.`;
      yield { type: 'token', delta: fallbackSummary };
    } else if (!useCheckpointPause && roundsExecuted >= batchCycles) {
      const savedAssets = options.mediaGateway?.listAssets() ?? [];
      const assetsNote =
        savedAssets.length > 0
          ? ` Já existem ${savedAssets.length} imagem(ns) salva(s) em \`assets/\` (${savedAssets
              .slice(0, 6)
              .map((a) => a.assetPath)
              .join(', ')}).`
          : '';
      yield {
        type: 'token',
        delta: `O turno atingiu o limite de etapas de ferramentas antes de concluir a proposta.${assetsNote} Responda "continue" para eu finalizar aplicando esses assets na apresentação.`,
      };
    } else if (lastFinishReason === 'length') {
      const detail = lastHadReasoning
        ? 'O modelo esgotou o limite de tokens da resposta durante o raciocínio antes de emitir a proposta.'
        : 'O modelo esgotou o limite de tokens da resposta antes de concluir a chamada de ferramenta.';
      yield {
        type: 'token',
        delta: `${detail} Tente pedir em duas etapas menores (ex.: primeiro atualizar os layouts e depois aplicar as imagens e o fitting no deck).`,
      };
    } else {
      yield {
        type: 'token',
        delta:
          'O modelo encerrou o turno sem retornar texto ou proposta. Tente reenviar o pedido ou dividi-lo em etapas menores (ex.: primeiro layouts, depois slides).',
      };
    }
  }

  yield {
    type: 'usage',
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    totalTokens: totalPromptTokens + totalCompletionTokens,
    estimatedCostUsd: Number(turnSpentUsd.toFixed(6)),
    rounds: roundsExecuted,
  };
  yield { type: 'done' };
}

export { BudgetExceededError };
