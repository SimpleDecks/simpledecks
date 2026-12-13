import { AIBudgetGuard, type TokenUsage } from './budget.js';
import {
  runAgentLoop,
  type AITurnProvider,
  type HarnessChatInput,
  type HarnessStreamEvent,
  type PausedLoopState,
  type ProviderToolCall,
  type ProviderTurnEvent,
  type ProviderTurnRequest,
} from './loop.js';
import type { AIMediaGateway } from './media-search.js';
import { buildStaticSystemPrompt, type EditorialMode } from './prompts.js';
import type { ExternalDeckContextAccessor } from './tools.js';
import type { ReferenceDirectoryManager } from './reference-dirs.js';

export interface ChatMessage {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface LayoutContextSummary {
  readonly name: string;
  readonly blocks: readonly string[];
}

export interface AIChatRequest extends HarnessChatInput {
  readonly messages: readonly ChatMessage[];
  readonly editorialMode?: EditorialMode;
  readonly currentDeckName?: string;
  readonly currentDeckMdx: string;
  readonly activeSlideIndex: number;
  readonly availableLayouts: readonly string[];
  readonly layoutSpecs?: readonly LayoutContextSummary[];
  readonly layoutSources?: Readonly<Record<string, string>>;
  readonly workspaceDecks?: Readonly<Record<string, string>>;
}

export type AIStreamEvent = HarnessStreamEvent;

export interface AIStreamChatOptions {
  readonly resumeState?: PausedLoopState;
  readonly checkpointEveryRounds?: number;
  readonly referenceDirs?: ReferenceDirectoryManager;
  readonly externalDecks?: ExternalDeckContextAccessor;
}

export interface AIProvider {
  readonly name: string;
  streamChat(
    request: AIChatRequest,
    signal?: AbortSignal,
    budgetGuard?: AIBudgetGuard,
    mediaGateway?: AIMediaGateway,
    options?: AIStreamChatOptions,
  ): AsyncIterable<AIStreamEvent>;
}

/**
 * Helper mantido para compatibilidade e inspeção: retorna o system prompt estático do modo escolhido.
 */
export function buildSystemPrompt(request: Pick<AIChatRequest, 'editorialMode'>): string {
  return buildStaticSystemPrompt(request.editorialMode ?? 'auto');
}

export class MockAIProvider implements AIProvider, AITurnProvider {
  public readonly name = 'mock-ai-provider';
  public readonly model = 'deepseek/deepseek-v4.1-flash';

  public async *streamTurn(request: ProviderTurnRequest): AsyncIterable<ProviderTurnEvent> {
    const toolMessages = request.messages.filter((m) => m.role === 'tool');
    const lastUser = [...request.messages].reverse().find((m) => m.role === 'user');
    const rawUserContent = lastUser?.content ?? '';
    const userMarker = '[PEDIDO DO USUÁRIO]';
    const userMarkerIdx = rawUserContent.lastIndexOf(userMarker);
    const prompt = (
      userMarkerIdx >= 0 ? rawUserContent.slice(userMarkerIdx + userMarker.length) : rawUserContent
    )
      .trim()
      .toLowerCase();
    const wantsLayout = prompt.includes('layout') || prompt.includes('.mdl');

    // Rodada 1: planeja roteiro (ou propõe layout diretamente)
    if (toolMessages.length === 0) {
      if (wantsLayout) {
        const mdlContent = [
          '[ t | t | t | t | t | t ]',
          '[ a | a | b | b | c | c ]',
          '[ a | a | b | b | c | c ]',
          '',
          'default.bgcolor="#161512"',
          'default.fontcolor="#e0dedb"',
          't.h1.fontcolor="#d4962a"',
          'a.bgcolor="#262421"',
          'b.bgcolor="#302e2b"',
          'c.bgcolor="#262421"',
        ].join('\n');

        yield {
          type: 'turn_end',
          content: '',
          toolCalls: [
            {
              id: 'mock_call_layout_1',
              name: 'propor_layout',
              argumentsJson: JSON.stringify({
                targetName: 'trio_ia.mdl',
                mdlContent,
              }),
            },
          ],
          usage: { promptTokens: 420, completionTokens: 160, totalTokens: 580 },
        };
        return;
      }

      yield {
        type: 'turn_end',
        content: '',
        toolCalls: [
          {
            id: 'mock_call_plan_1',
            name: 'planejar_roteiro',
            argumentsJson: JSON.stringify({
              audience: 'Equipe técnica',
              thesis: 'Apresentação estruturada em texto puro com validação determinística.',
              slides: [
                {
                  title: 'Proposta Revisada pela IA',
                  layout: 'capa.mdl',
                  objective: 'Abertura com tese principal',
                  visualElement: 'capa',
                },
                {
                  title: 'Fluxo com Auto-Reparo no Domínio',
                  layout: 'painel_ia.mdl',
                  objective: 'Mostrar pipeline de validação e undo em 1 clique',
                  visualElement: 'mermaid flowchart',
                },
              ],
            }),
          },
        ],
        usage: { promptTokens: 480, completionTokens: 140, totalTokens: 620 },
      };
      return;
    }

    // Rodada 2 (se ainda só planejou roteiro): gera proposta validada do deck
    if (!wantsLayout && toolMessages.length === 1) {
      const mdxContent = [
        '---',
        'title: Proposta Gerada pela IA',
        'author: usuario-demo',
        'default_layout: painel_ia.mdl',
        'aspect_ratio: 16:9',
        'theme: dark',
        '---',
        '',
        ':: layout capa.mdl',
        ':: t',
        '# **Proposta Revisada pela IA**',
        ':: s',
        'Estrutura editorial validada com auto-reparo no domínio',
        '',
        ':: notes',
        'Abrir destacando a tese central e a arquitetura texto-primeiro.',
        '',
        '---',
        '',
        ':: t',
        '# **Pipeline validado antes de chegar ao palco**',
        '',
        ':: a',
        '- Roteiro planejado antes da redação dos slides',
        '- Validação automática pelo compilador `.mdx` v2',
        '- Undo em 1 clique preservando autoria humana',
        '',
        ':: b',
        '```mermaid',
        'flowchart LR',
        '  A["Prompt"] --> B["Roteiro"] --> C["Validador"] --> D["Aplicar / Undo"]',
        '```',
        '',
        ':: notes',
        'Explicar cada estágio do pipeline e como os diagnósticos impedem slides quebrados.',
      ].join('\n');

      yield {
        type: 'turn_end',
        content: '',
        toolCalls: [
          {
            id: 'mock_call_deck_2',
            name: 'propor_deck',
            argumentsJson: JSON.stringify({
              action: 'replace_deck',
              mdxContent,
            }),
          },
        ],
        usage: { promptTokens: 640, completionTokens: 290, totalTokens: 930 },
      };
      return;
    }

    // Rodada final: resumo textual curto ao usuário
    const summaryText = wantsLayout
      ? 'Layout `trio_ia.mdl` validado com 0 erros pelo parser LSD v2.1. Revise a prévia abaixo e clique em "Aplicar proposta".'
      : 'Roteiro estruturado e proposta validada com 0 erros no compilador `.mdx` v2 (incluindo diagrama Mermaid e notas do apresentador). Revise o preview e aplique quando quiser.';

    for (let i = 0; i < summaryText.length; i += 48) {
      yield { type: 'token', delta: summaryText.slice(i, i + 48) };
    }
    yield {
      type: 'turn_end',
      content: summaryText,
      toolCalls: [],
      usage: { promptTokens: 780, completionTokens: 65, totalTokens: 845 },
    };
  }

  public async *streamChat(
    request: AIChatRequest,
    signal?: AbortSignal,
    budgetGuard?: AIBudgetGuard,
    mediaGateway?: AIMediaGateway,
    options?: AIStreamChatOptions,
  ): AsyncIterable<AIStreamEvent> {
    yield* runAgentLoop(this, request, {
      ...(signal ? { signal } : {}),
      ...(budgetGuard ? { budgetGuard } : {}),
      ...(mediaGateway ? { mediaGateway } : {}),
      ...(options?.resumeState ? { resumeState: options.resumeState } : {}),
      ...(options?.checkpointEveryRounds !== undefined
        ? { checkpointEveryRounds: options.checkpointEveryRounds }
        : {}),
      ...(options?.referenceDirs ? { referenceDirs: options.referenceDirs } : {}),
      ...(options?.externalDecks ? { externalDecks: options.externalDecks } : {}),
    });
  }
}

interface OpenRouterToolCallDelta {
  readonly index?: number;
  readonly id?: string;
  readonly function?: {
    readonly name?: string;
    readonly arguments?: string;
  };
}

interface OpenRouterChunkPayload {
  readonly choices?: ReadonlyArray<{
    readonly finish_reason?: string | null;
    readonly delta?: {
      readonly content?: string | null;
      readonly reasoning?: string | null;
      readonly reasoning_content?: string | null;
      readonly tool_calls?: readonly OpenRouterToolCallDelta[];
    };
  }>;
  readonly usage?: {
    readonly prompt_tokens?: number;
    readonly completion_tokens?: number;
    readonly total_tokens?: number;
  };
}

export function buildOpenRouterRequestBody(
  model: string,
  request: ProviderTurnRequest,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    stream: true,
    stream_options: { include_usage: true },
    temperature: request.temperature,
    max_tokens: request.maxTokens,
    provider: {
      data_collection: 'deny',
    },
    messages: request.messages,
  };

  if (request.tools && request.tools.length > 0 && request.toolChoice !== 'none') {
    body['tools'] = request.tools;
    if (request.toolChoice) {
      body['tool_choice'] = request.toolChoice;
    }
  }

  return body;
}

export class OpenRouterProvider implements AIProvider, AITurnProvider {
  public readonly name = 'openrouter-deepseek';
  public readonly model: string;
  private readonly apiKey: string;
  private readonly appPublicUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly retryBaseDelayMs: number;

  constructor(options: {
    readonly apiKey: string;
    readonly model: string;
    readonly appPublicUrl: string;
    readonly timeoutMs: number;
    readonly fetchImpl?: typeof fetch;
    readonly retryBaseDelayMs?: number;
  }) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.appPublicUrl = options.appPublicUrl;
    this.timeoutMs = options.timeoutMs;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 600;
  }

  private async waitRetryBackoff(attempt: number, signal?: AbortSignal): Promise<void> {
    const delayMs = this.retryBaseDelayMs * attempt;
    if (delayMs <= 0) {
      return;
    }
    await new Promise<void>((resolveDelay, rejectDelay) => {
      if (signal?.aborted) {
        rejectDelay(signal.reason ?? new DOMException('Aborted', 'AbortError'));
        return;
      }
      const onAbort = (): void => {
        clearTimeout(timer);
        rejectDelay(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolveDelay();
      }, delayMs);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  public async *streamTurn(request: ProviderTurnRequest): AsyncIterable<ProviderTurnEvent> {
    const body = buildOpenRouterRequestBody(this.model, request);
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const timeoutSignal = AbortSignal.timeout(this.timeoutMs);
      const signal = request.signal
        ? AbortSignal.any([request.signal, timeoutSignal])
        : timeoutSignal;

      let emittedVisibleToken = false;
      try {
        const response = await this.fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.apiKey}`,
            'HTTP-Referer': this.appPublicUrl,
            'X-Title': 'SimpleDeck Web',
            'X-Data-Collection': 'deny',
          },
          body: JSON.stringify(body),
          signal,
        });

        if (!response.ok || !response.body) {
          const isRetryableHttp = response.status === 429 || response.status >= 500;
          if (isRetryableHttp && attempt < maxAttempts && !request.signal?.aborted) {
            await this.waitRetryBackoff(attempt, request.signal);
            continue;
          }
          throw new Error(`OpenRouter respondeu com status ${response.status}.`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let contentAcc = '';
        let usage: TokenUsage | undefined;
        let finishReason: string | undefined;
        let hadReasoning = false;
        const toolCallsByIndex = new Map<
          number,
          { id: string; name: string; argumentsJson: string }
        >();

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              break;
            }
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line.startsWith('data:')) {
                continue;
              }
              const payload = line.slice(5).trim();
              if (payload === '[DONE]') {
                continue;
              }
              try {
                const parsed = JSON.parse(payload) as OpenRouterChunkPayload;
                if (
                  parsed.usage &&
                  typeof parsed.usage.prompt_tokens === 'number' &&
                  typeof parsed.usage.completion_tokens === 'number'
                ) {
                  usage = {
                    promptTokens: parsed.usage.prompt_tokens,
                    completionTokens: parsed.usage.completion_tokens,
                    totalTokens:
                      typeof parsed.usage.total_tokens === 'number'
                        ? parsed.usage.total_tokens
                        : parsed.usage.prompt_tokens + parsed.usage.completion_tokens,
                  };
                }

                const choice = parsed.choices?.[0];
                if (typeof choice?.finish_reason === 'string' && choice.finish_reason.length > 0) {
                  finishReason = choice.finish_reason;
                }
                const delta = choice?.delta;
                if (
                  (typeof delta?.reasoning === 'string' && delta.reasoning.length > 0) ||
                  (typeof delta?.reasoning_content === 'string' && delta.reasoning_content.length > 0)
                ) {
                  hadReasoning = true;
                }
                if (typeof delta?.content === 'string' && delta.content.length > 0) {
                  emittedVisibleToken = true;
                  contentAcc += delta.content;
                  yield { type: 'token', delta: delta.content };
                }

                if (Array.isArray(delta?.tool_calls)) {
                  for (const tcDelta of delta.tool_calls) {
                    const idx = typeof tcDelta.index === 'number' ? tcDelta.index : 0;
                    const entry = toolCallsByIndex.get(idx) ?? {
                      id: `call_${idx}`,
                      name: '',
                      argumentsJson: '',
                    };
                    if (typeof tcDelta.id === 'string' && tcDelta.id.length > 0) {
                      entry.id = tcDelta.id;
                    }
                    if (typeof tcDelta.function?.name === 'string') {
                      entry.name += tcDelta.function.name;
                    }
                    if (typeof tcDelta.function?.arguments === 'string') {
                      entry.argumentsJson += tcDelta.function.arguments;
                    }
                    toolCallsByIndex.set(idx, entry);
                  }
                }
              } catch {
                // Ignora comentários SSE ou linhas keep-alive
              }
            }
          }

          const toolCalls: ProviderToolCall[] = [...toolCallsByIndex.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([, entry]) => ({
              id: entry.id,
              name: entry.name,
              argumentsJson: entry.argumentsJson,
            }))
            .filter((tc) => tc.name.length > 0);

          yield {
            type: 'turn_end',
            content: contentAcc,
            toolCalls,
            ...(finishReason ? { finishReason } : {}),
            ...(hadReasoning ? { hadReasoning: true } : {}),
            ...(usage ? { usage } : {}),
          };
          return;
        } finally {
          reader.releaseLock();
        }
      } catch (err: unknown) {
        const isDefinitiveClientErr =
          err instanceof Error && /^OpenRouter respondeu com status 4(?!29)\d\d/.test(err.message);
        if (
          attempt < maxAttempts &&
          !request.signal?.aborted &&
          !emittedVisibleToken &&
          !isDefinitiveClientErr
        ) {
          await this.waitRetryBackoff(attempt, request.signal);
          continue;
        }
        throw err;
      }
    }
  }

  public async *streamChat(
    request: AIChatRequest,
    signal?: AbortSignal,
    budgetGuard?: AIBudgetGuard,
    mediaGateway?: AIMediaGateway,
    options?: AIStreamChatOptions,
  ): AsyncIterable<AIStreamEvent> {
    yield* runAgentLoop(this, request, {
      ...(signal ? { signal } : {}),
      ...(budgetGuard ? { budgetGuard } : {}),
      ...(mediaGateway ? { mediaGateway } : {}),
      ...(options?.resumeState ? { resumeState: options.resumeState } : {}),
      ...(options?.checkpointEveryRounds !== undefined
        ? { checkpointEveryRounds: options.checkpointEveryRounds }
        : {}),
      ...(options?.referenceDirs ? { referenceDirs: options.referenceDirs } : {}),
      ...(options?.externalDecks ? { externalDecks: options.externalDecks } : {}),
    });
  }
}
