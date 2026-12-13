import type { Diagnostic } from '../domain/index.js';
import type { KeyValueStoreAdapter } from '../storage/local-store.js';
import type { AIProposal } from './proposal-parser.js';

export type EditorialMode = 'auto' | 'executivo' | 'didatico' | 'tecnico' | 'pitch';

export interface AIChatToolStep {
  readonly name: string;
  readonly status: 'running' | 'ok' | 'repair';
  readonly summary: string;
}

export interface AIChatUsageSummary {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd: number;
  readonly rounds: number;
}

export interface AIChatCheckpoint {
  readonly checkpointId: string;
  readonly cyclesCompleted: number;
  readonly nextCycles: number;
  readonly spentUsd: number;
  readonly estimatedRemainingPercent: number;
  readonly estimatedRemainingUsd: number | null;
  readonly summary: string;
  decision?: 'pending' | 'continued' | 'stopped';
}

export interface StoredChatMessage {
  readonly role: 'user' | 'assistant';
  content: string;
  tools?: AIChatToolStep[];
  proposals?: AIProposal[];
  checkpoint?: AIChatCheckpoint;
  usage?: AIChatUsageSummary;
}

export interface StoredChatSession {
  readonly schemaVersion: 2;
  readonly editorialMode: EditorialMode;
  readonly messages: readonly StoredChatMessage[];
}

const CHAT_STORAGE_KEY = 'ai-chat-v2';
const MAX_PERSISTED_MESSAGES = 40;
const COMPACT_TRIGGER_MESSAGES = 14;
const COMPACT_TRIGGER_CHARS = 24_000;
const RECENT_KEEP_COUNT = 6;

const VALID_MODES = new Set<string>(['auto', 'executivo', 'didatico', 'tecnico', 'pitch']);

function sanitizeToolStep(raw: unknown): AIChatToolStep | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const status = obj['status'];
  if (
    typeof obj['name'] !== 'string' ||
    (status !== 'running' && status !== 'ok' && status !== 'repair') ||
    typeof obj['summary'] !== 'string'
  ) {
    return null;
  }
  return { name: obj['name'], status, summary: obj['summary'] };
}

function sanitizeProposal(raw: unknown): AIProposal | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const action = obj['action'];
  if (
    (action !== 'create_deck' &&
      action !== 'replace_deck' &&
      action !== 'update_slide' &&
      action !== 'propose_layout') ||
    typeof obj['content'] !== 'string'
  ) {
    return null;
  }
  const diagnostics = Array.isArray(obj['diagnostics'])
    ? (obj['diagnostics'] as Diagnostic[])
    : [];
  const targetName = typeof obj['targetName'] === 'string' ? obj['targetName'] : undefined;
  return {
    action,
    ...(targetName ? { targetName } : {}),
    content: obj['content'],
    diagnostics,
    hasErrors: Boolean(obj['hasErrors']),
  };
}

function sanitizeCheckpoint(raw: unknown): AIChatCheckpoint | undefined {
  if (typeof raw !== 'object' || raw === null) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj['checkpointId'] !== 'string' ||
    typeof obj['cyclesCompleted'] !== 'number' ||
    typeof obj['nextCycles'] !== 'number' ||
    typeof obj['spentUsd'] !== 'number' ||
    typeof obj['estimatedRemainingPercent'] !== 'number' ||
    typeof obj['summary'] !== 'string'
  ) {
    return undefined;
  }
  const dec = obj['decision'];
  const decision: 'pending' | 'continued' | 'stopped' =
    dec === 'continued' || dec === 'stopped' ? dec : 'pending';
  return {
    checkpointId: obj['checkpointId'],
    cyclesCompleted: obj['cyclesCompleted'],
    nextCycles: obj['nextCycles'],
    spentUsd: obj['spentUsd'],
    estimatedRemainingPercent: obj['estimatedRemainingPercent'],
    estimatedRemainingUsd:
      typeof obj['estimatedRemainingUsd'] === 'number' ? obj['estimatedRemainingUsd'] : null,
    summary: obj['summary'],
    decision,
  };
}

function sanitizeUsage(raw: unknown): AIChatUsageSummary | undefined {
  if (typeof raw !== 'object' || raw === null) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj['promptTokens'] !== 'number' ||
    typeof obj['completionTokens'] !== 'number' ||
    typeof obj['totalTokens'] !== 'number' ||
    typeof obj['estimatedCostUsd'] !== 'number' ||
    typeof obj['rounds'] !== 'number'
  ) {
    return undefined;
  }
  return {
    promptTokens: obj['promptTokens'],
    completionTokens: obj['completionTokens'],
    totalTokens: obj['totalTokens'],
    estimatedCostUsd: obj['estimatedCostUsd'],
    rounds: obj['rounds'],
  };
}

export async function loadChatSession(adapter: KeyValueStoreAdapter): Promise<StoredChatSession> {
  const fallback: StoredChatSession = {
    schemaVersion: 2,
    editorialMode: 'auto',
    messages: [],
  };

  try {
    const raw = await adapter.getItem(CHAT_STORAGE_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return fallback;
    }
    const obj = parsed as Record<string, unknown>;
    const rawMode = obj['editorialMode'];
    const editorialMode: EditorialMode =
      typeof rawMode === 'string' && VALID_MODES.has(rawMode)
        ? (rawMode as EditorialMode)
        : 'auto';

    const rawMessages = Array.isArray(obj['messages']) ? obj['messages'] : [];
    const messages: StoredChatMessage[] = [];
    for (const item of rawMessages.slice(-MAX_PERSISTED_MESSAGES)) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const m = item as Record<string, unknown>;
      if ((m['role'] !== 'user' && m['role'] !== 'assistant') || typeof m['content'] !== 'string') {
        continue;
      }
      const tools = Array.isArray(m['tools'])
        ? m['tools'].map(sanitizeToolStep).filter((t): t is AIChatToolStep => t !== null)
        : undefined;
      const proposals = Array.isArray(m['proposals'])
        ? m['proposals'].map(sanitizeProposal).filter((p): p is AIProposal => p !== null)
        : undefined;
      const checkpoint = sanitizeCheckpoint(m['checkpoint']);
      const usage = sanitizeUsage(m['usage']);

      messages.push({
        role: m['role'],
        content: m['content'],
        ...(tools && tools.length > 0 ? { tools } : {}),
        ...(proposals && proposals.length > 0 ? { proposals } : {}),
        ...(checkpoint ? { checkpoint } : {}),
        ...(usage ? { usage } : {}),
      });
    }

    return {
      schemaVersion: 2,
      editorialMode,
      messages,
    };
  } catch {
    return fallback;
  }
}

export async function saveChatSession(
  session: StoredChatSession,
  adapter: KeyValueStoreAdapter,
): Promise<void> {
  const trimmed: StoredChatSession = {
    schemaVersion: 2,
    editorialMode: session.editorialMode,
    messages: session.messages.slice(-MAX_PERSISTED_MESSAGES),
  };
  await adapter.setItem(CHAT_STORAGE_KEY, JSON.stringify(trimmed));
}

/**
 * Compacta automaticamente o histórico enviado para a API quando a conversa cresce demais,
 * preservando intactas as últimas 6 mensagens e condensando o anterior em um resumo objetivo.
 */
export function compactMessagesForApi(
  messages: readonly StoredChatMessage[],
): readonly { readonly role: 'user' | 'assistant'; readonly content: string }[] {
  const nonEmpty = messages
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 14_000),
    }))
    .filter((m) => m.content.length > 0);

  const totalChars = nonEmpty.reduce((acc, m) => acc + m.content.length, 0);
  if (nonEmpty.length <= COMPACT_TRIGGER_MESSAGES && totalChars <= COMPACT_TRIGGER_CHARS) {
    return nonEmpty;
  }

  const splitAt = Math.max(0, nonEmpty.length - RECENT_KEEP_COUNT);
  const older = nonEmpty.slice(0, splitAt);
  const recent = nonEmpty.slice(splitAt);

  if (older.length === 0) {
    return recent;
  }

  const summaryLines = older.map((m, idx) => {
    const speaker = m.role === 'user' ? 'Usuário' : 'Assistente';
    const compactText = m.content.replace(/\s+/g, ' ').slice(0, 180);
    return `${idx + 1}. ${speaker}: ${compactText}`;
  });

  const compactedPrefix = {
    role: 'assistant' as const,
    content: `[Resumo compactado das ${older.length} mensagens anteriores desta sessão]\n${summaryLines.join('\n')}`,
  };

  return [compactedPrefix, ...recent];
}
