import type { Diagnostic } from '../domain/index.js';
import type {
  AIChatCheckpoint,
  AIChatToolStep,
  AIChatUsageSummary,
  EditorialMode,
  StoredChatMessage,
} from './chat-store.js';
import type { AIProposal, AIProposalActionType } from './proposal-parser.js';

export interface AIStatusResponse {
  readonly enabled: boolean;
  readonly mode: 'local' | 'vps' | 'offline';
  readonly provider: string | null;
  readonly model: string | null;
  readonly code: string;
  readonly historyEnabled?: boolean;
}

export interface AIClientMessage {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface AIConversationSummary {
  readonly id: string;
  readonly title: string | null;
  readonly editorialMode: EditorialMode;
  readonly archived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AIConversationDetail {
  readonly conversation: AIConversationSummary;
  readonly messages: readonly StoredChatMessage[];
}

export interface AIReferenceDirSummary {
  readonly id: string;
  readonly alias: string;
  readonly addedAt: string;
}

export interface AIExternalDeckSummary {
  readonly id: string;
  readonly fileName: string;
  readonly format: 'pptx' | 'pdf';
  readonly aspectRatio: '16:9' | '4:3';
  readonly detectedTheme?: 'light' | 'dark';
  readonly slideCount: number;
  readonly extractedAssets: readonly string[];
  readonly warnings: readonly string[];
  readonly uploadedAt: string;
}

export interface AIChatRequestPayload {
  readonly conversationId?: string;
  readonly resumeCheckpointId?: string;
  readonly messages: readonly AIClientMessage[];
  readonly editorialMode?: EditorialMode;
  readonly currentDeckName?: string;
  readonly currentDeckMdx: string;
  readonly activeSlideIndex: number;
  readonly availableLayouts: readonly string[];
  readonly layoutSpecs?: readonly { readonly name: string; readonly blocks: readonly string[] }[];
  readonly layoutSources?: Readonly<Record<string, string>>;
  readonly workspaceDecks?: Readonly<Record<string, string>>;
}

export interface AIStreamCallbacks {
  readonly onConversation?: (conv: {
    readonly id: string;
    readonly title: string | null;
    readonly editorialMode: EditorialMode;
  }) => void;
  readonly onTool?: (step: AIChatToolStep) => void;
  readonly onReset?: () => void;
  readonly onToken: (delta: string) => void;
  readonly onProposal?: (proposal: AIProposal) => void;
  readonly onCheckpoint?: (checkpoint: AIChatCheckpoint) => void;
  readonly onUsage?: (usage: AIChatUsageSummary) => void;
  readonly onDone: () => void;
  readonly onError: (message: string, code?: string) => void;
}

const VALID_MODES = new Set<string>(['auto', 'executivo', 'didatico', 'tecnico', 'pitch']);

function parseEditorialMode(value: unknown): EditorialMode {
  return typeof value === 'string' && VALID_MODES.has(value) ? (value as EditorialMode) : 'auto';
}

export async function fetchAIStatus(): Promise<AIStatusResponse> {
  try {
    const res = await fetch('/api/ai/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return {
        enabled: false,
        mode: 'offline',
        provider: null,
        model: null,
        code: 'BACKEND_UNAVAILABLE',
        historyEnabled: false,
      };
    }
    const data = (await res.json()) as Partial<AIStatusResponse>;
    return {
      enabled: Boolean(data.enabled),
      mode: data.mode === 'local' || data.mode === 'vps' ? data.mode : 'offline',
      provider: typeof data.provider === 'string' ? data.provider : null,
      model: typeof data.model === 'string' ? data.model : null,
      code: typeof data.code === 'string' ? data.code : 'UNKNOWN',
      historyEnabled: Boolean(data.historyEnabled),
    };
  } catch {
    return {
      enabled: false,
      mode: 'offline',
      provider: null,
      model: null,
      code: 'BACKEND_UNAVAILABLE',
      historyEnabled: false,
    };
  }
}

export async function fetchAIReferenceDirs(): Promise<readonly AIReferenceDirSummary[] | null> {
  try {
    const res = await fetch('/api/ai/reference-dirs', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { dirs?: AIReferenceDirSummary[] };
    return Array.isArray(data.dirs) ? data.dirs : [];
  } catch {
    return null;
  }
}

export async function addAIReferenceDir(
  path: string,
): Promise<
  | { readonly ok: true; readonly dir: AIReferenceDirSummary; readonly dirs: readonly AIReferenceDirSummary[] }
  | { readonly ok: false; readonly message: string }
> {
  try {
    const res = await fetch('/api/ai/reference-dirs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ path }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      dir?: AIReferenceDirSummary;
      dirs?: AIReferenceDirSummary[];
      message?: string;
    };
    if (!res.ok || !data.dir) {
      return {
        ok: false,
        message: data.message ?? `Não foi possível adicionar a pasta (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      dir: data.dir,
      dirs: Array.isArray(data.dirs) ? data.dirs : [data.dir],
    };
  } catch {
    return {
      ok: false,
      message: 'Servidor local indisponível. Rode npm run start:local para usar /add-dir.',
    };
  }
}

export async function removeAIReferenceDir(
  idOrAlias: string,
): Promise<
  | { readonly ok: true; readonly dirs: readonly AIReferenceDirSummary[] }
  | { readonly ok: false; readonly message: string }
> {
  try {
    const res = await fetch(`/api/ai/reference-dirs/${encodeURIComponent(idOrAlias)}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json().catch(() => ({}))) as {
      dirs?: AIReferenceDirSummary[];
      message?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        message: data.message ?? `Não foi possível remover a pasta (HTTP ${res.status}).`,
      };
    }
    return { ok: true, dirs: Array.isArray(data.dirs) ? data.dirs : [] };
  } catch {
    return { ok: false, message: 'Servidor local indisponível ao remover pasta de referência.' };
  }
}

export async function fetchAIExternalDecks(): Promise<readonly AIExternalDeckSummary[] | null> {
  try {
    const res = await fetch('/api/ai/external-decks', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { decks?: AIExternalDeckSummary[] };
    return Array.isArray(data.decks) ? data.decks : [];
  } catch {
    return null;
  }
}

export async function uploadAIExternalDeck(
  fileName: string,
  bytes: ArrayBuffer,
): Promise<
  | {
      readonly ok: true;
      readonly deck: AIExternalDeckSummary;
      readonly decks: readonly AIExternalDeckSummary[];
    }
  | { readonly ok: false; readonly message: string }
> {
  try {
    const res = await fetch(`/api/ai/external-decks/upload?name=${encodeURIComponent(fileName)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        Accept: 'application/json',
      },
      body: bytes,
    });
    const data = (await res.json().catch(() => ({}))) as {
      deck?: AIExternalDeckSummary;
      decks?: AIExternalDeckSummary[];
      message?: string;
    };
    if (!res.ok || !data.deck) {
      return {
        ok: false,
        message: data.message ?? `Não foi possível analisar o arquivo (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      deck: data.deck,
      decks: Array.isArray(data.decks) ? data.decks : [data.deck],
    };
  } catch {
    return {
      ok: false,
      message: 'Servidor local indisponível. Rode npm run start:local para converter PPTX/PDF.',
    };
  }
}

export async function convertAIExternalDeckDirect(
  deckId: string,
): Promise<
  | {
      readonly ok: true;
      readonly proposal: AIProposal;
      readonly slideCount: number;
      readonly layoutSummary: Readonly<Record<string, number>>;
      readonly extractedAssets: readonly string[];
      readonly warnings: readonly string[];
    }
  | { readonly ok: false; readonly message: string }
> {
  try {
    const res = await fetch(`/api/ai/external-decks/${encodeURIComponent(deckId)}/convert`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json().catch(() => ({}))) as {
      proposal?: {
        action?: string;
        targetName?: string;
        content?: string;
        diagnostics?: Diagnostic[];
        hasErrors?: boolean;
        slideCount?: number;
      };
      layoutSummary?: Record<string, number>;
      extractedAssets?: string[];
      warnings?: string[];
      message?: string;
    };
    if (!res.ok || !data.proposal || typeof data.proposal.content !== 'string') {
      return {
        ok: false,
        message: data.message ?? `Não foi possível converter o arquivo (HTTP ${res.status}).`,
      };
    }
    const proposal: AIProposal = {
      action:
        data.proposal.action === 'replace_deck' ||
        data.proposal.action === 'update_slide' ||
        data.proposal.action === 'propose_layout'
          ? data.proposal.action
          : 'create_deck',
      ...(typeof data.proposal.targetName === 'string'
        ? { targetName: data.proposal.targetName }
        : {}),
      content: data.proposal.content,
      diagnostics: Array.isArray(data.proposal.diagnostics) ? data.proposal.diagnostics : [],
      hasErrors: Boolean(data.proposal.hasErrors),
    };
    return {
      ok: true,
      proposal,
      slideCount: typeof data.proposal.slideCount === 'number' ? data.proposal.slideCount : 0,
      layoutSummary: data.layoutSummary ?? {},
      extractedAssets: Array.isArray(data.extractedAssets) ? data.extractedAssets : [],
      warnings: Array.isArray(data.warnings) ? data.warnings : [],
    };
  } catch {
    return {
      ok: false,
      message: 'Servidor local indisponível ao converter o arquivo.',
    };
  }
}

export async function removeAIExternalDeck(
  deckId: string,
): Promise<
  | { readonly ok: true; readonly decks: readonly AIExternalDeckSummary[] }
  | { readonly ok: false; readonly message: string }
> {
  try {
    const res = await fetch(`/api/ai/external-decks/${encodeURIComponent(deckId)}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json().catch(() => ({}))) as {
      decks?: AIExternalDeckSummary[];
      message?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        message: data.message ?? `Não foi possível remover o arquivo (HTTP ${res.status}).`,
      };
    }
    return { ok: true, decks: Array.isArray(data.decks) ? data.decks : [] };
  } catch {
    return { ok: false, message: 'Servidor local indisponível ao remover arquivo externo.' };
  }
}

export async function fetchAIConversations(
  options: { readonly archived?: boolean; readonly query?: string } = {},
): Promise<readonly AIConversationSummary[] | null> {
  try {
    const params = new URLSearchParams();
    if (options.archived) {
      params.set('archived', 'true');
    }
    if (options.query && options.query.trim().length > 0) {
      params.set('q', options.query.trim());
    }
    const qs = params.toString();
    const res = await fetch(`/api/ai/conversations${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { conversations?: AIConversationSummary[] };
    return Array.isArray(data.conversations) ? data.conversations : [];
  } catch {
    return null;
  }
}

export async function fetchAIConversationDetail(
  conversationId: string,
): Promise<AIConversationDetail | null> {
  try {
    const res = await fetch(`/api/ai/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as {
      conversation?: AIConversationSummary;
      messages?: Array<{
        role: 'user' | 'assistant';
        content: string;
        tools?: AIChatToolStep[];
        proposals?: AIProposal[];
        usage?: AIChatUsageSummary | null;
      }>;
    };
    if (!data.conversation || !Array.isArray(data.messages)) {
      return null;
    }
    const messages: StoredChatMessage[] = data.messages.map((m) => ({
      role: m.role,
      content: m.content,
      ...(Array.isArray(m.tools) && m.tools.length > 0 ? { tools: [...m.tools] } : {}),
      ...(Array.isArray(m.proposals) && m.proposals.length > 0
        ? { proposals: [...m.proposals] }
        : {}),
      ...(m.usage ? { usage: m.usage } : {}),
    }));
    return {
      conversation: data.conversation,
      messages,
    };
  } catch {
    return null;
  }
}

export async function createAIConversation(
  options: { readonly title?: string; readonly editorialMode?: EditorialMode } = {},
): Promise<AIConversationSummary | null> {
  try {
    const res = await fetch('/api/ai/conversations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(options),
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { conversation?: AIConversationSummary };
    return data.conversation ?? null;
  } catch {
    return null;
  }
}

export async function updateAIConversation(
  conversationId: string,
  patch: {
    readonly title?: string;
    readonly editorialMode?: EditorialMode;
    readonly archived?: boolean;
  },
): Promise<AIConversationSummary | null> {
  try {
    const res = await fetch(`/api/ai/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { conversation?: AIConversationSummary };
    return data.conversation ?? null;
  } catch {
    return null;
  }
}

function parseStructuredProposal(raw: Record<string, unknown>): AIProposal | null {
  const action = raw['action'];
  if (
    (action !== 'create_deck' &&
      action !== 'replace_deck' &&
      action !== 'update_slide' &&
      action !== 'propose_layout') ||
    typeof raw['content'] !== 'string'
  ) {
    return null;
  }
  const targetName = typeof raw['targetName'] === 'string' ? raw['targetName'] : undefined;
  const diagnostics = Array.isArray(raw['diagnostics'])
    ? (raw['diagnostics'] as Diagnostic[])
    : [];
  return {
    action: action as AIProposalActionType,
    ...(targetName ? { targetName } : {}),
    content: raw['content'],
    diagnostics,
    hasErrors: Boolean(raw['hasErrors']),
  };
}

export function formatAIStreamTransportError(err: unknown): string {
  if (!(err instanceof Error)) {
    return 'Servidor local da IA indisponível. Execute npm run start:local.';
  }
  const raw = err.message.trim();
  if (
    /error in input stream|network error|failed to fetch|load failed|body stream|incomplete chunked|econnreset|terminated/i.test(
      raw,
    )
  ) {
    return 'A conexão de streaming com o servidor local foi interrompida durante a geração. Verifique se o servidor segue ativo e tente novamente (ou peça em etapas menores).';
  }
  return raw.length > 0
    ? raw
    : 'Servidor local da IA indisponível. Execute npm run start:local.';
}

export async function streamAIChat(
  payload: AIChatRequestPayload,
  callbacks: AIStreamCallbacks,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  try {
    const response = await fetchImpl('/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(payload),
      ...(signal ? { signal } : {}),
    });

    if (!response.ok || !response.body) {
      let errMsg = `Erro HTTP ${response.status} ao consultar o assistente de IA.`;
      let errCode: string | undefined;
      try {
        const errJson = (await response.json()) as { message?: string; error?: string };
        if (errJson.message) {
          errMsg = errJson.message;
        }
        errCode = errJson.error;
      } catch {
        // fallback para mensagem padrao
      }
      callbacks.onError(errMsg, errCode);
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let currentEvent = 'token';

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
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
            continue;
          }
          if (!line.startsWith('data:')) {
            continue;
          }
          const rawJson = line.slice(5).trim();
          try {
            const parsed = JSON.parse(rawJson) as Record<string, unknown>;
            if (currentEvent === 'conversation') {
              if (typeof parsed['id'] === 'string') {
                callbacks.onConversation?.({
                  id: parsed['id'],
                  title: typeof parsed['title'] === 'string' ? parsed['title'] : null,
                  editorialMode: parseEditorialMode(parsed['editorialMode']),
                });
              }
            } else if (currentEvent === 'token' && typeof parsed['delta'] === 'string') {
              callbacks.onToken(parsed['delta']);
            } else if (currentEvent === 'reset') {
              callbacks.onReset?.();
            } else if (currentEvent === 'tool') {
              const name = parsed['name'];
              const status = parsed['status'];
              const summary = parsed['summary'];
              if (
                typeof name === 'string' &&
                (status === 'running' || status === 'ok' || status === 'repair') &&
                typeof summary === 'string'
              ) {
                callbacks.onTool?.({ name, status, summary });
              }
            } else if (currentEvent === 'proposal') {
              const proposal = parseStructuredProposal(parsed);
              if (proposal) {
                callbacks.onProposal?.(proposal);
              }
            } else if (currentEvent === 'checkpoint') {
              if (
                typeof parsed['checkpointId'] === 'string' &&
                typeof parsed['cyclesCompleted'] === 'number' &&
                typeof parsed['nextCycles'] === 'number' &&
                typeof parsed['spentUsd'] === 'number' &&
                typeof parsed['estimatedRemainingPercent'] === 'number' &&
                typeof parsed['summary'] === 'string'
              ) {
                callbacks.onCheckpoint?.({
                  checkpointId: parsed['checkpointId'],
                  cyclesCompleted: parsed['cyclesCompleted'],
                  nextCycles: parsed['nextCycles'],
                  spentUsd: parsed['spentUsd'],
                  estimatedRemainingPercent: parsed['estimatedRemainingPercent'],
                  estimatedRemainingUsd:
                    typeof parsed['estimatedRemainingUsd'] === 'number'
                      ? parsed['estimatedRemainingUsd']
                      : null,
                  summary: parsed['summary'],
                  decision: 'pending',
                });
              }
            } else if (currentEvent === 'usage') {
              if (
                typeof parsed['promptTokens'] === 'number' &&
                typeof parsed['completionTokens'] === 'number' &&
                typeof parsed['totalTokens'] === 'number' &&
                typeof parsed['estimatedCostUsd'] === 'number' &&
                typeof parsed['rounds'] === 'number'
              ) {
                callbacks.onUsage?.({
                  promptTokens: parsed['promptTokens'],
                  completionTokens: parsed['completionTokens'],
                  totalTokens: parsed['totalTokens'],
                  estimatedCostUsd: parsed['estimatedCostUsd'],
                  rounds: parsed['rounds'],
                });
              }
            } else if (currentEvent === 'error') {
              const msg =
                typeof parsed['message'] === 'string'
                  ? parsed['message']
                  : 'Erro no provedor de IA.';
              const code = typeof parsed['code'] === 'string' ? parsed['code'] : undefined;
              callbacks.onError(msg, code);
              return;
            } else if (currentEvent === 'done') {
              callbacks.onDone();
              return;
            }
          } catch {
            // ignora linhas incompletas
          }
        }
      }
      callbacks.onDone();
    } finally {
      reader.releaseLock();
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      callbacks.onDone();
      return;
    }
    callbacks.onError(formatAIStreamTransportError(err), 'STREAM_INTERRUPTED');
  }
}
