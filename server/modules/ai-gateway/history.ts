import { randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync, openSync, closeSync, constants as fsConstants } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isEditorialMode, type EditorialMode } from './prompts.js';
import type { ValidatedProposalPayload } from './tools.js';

export const MAX_CONVERSATIONS_PER_OWNER = 100;
export const MAX_MESSAGES_PER_CONVERSATION = 300;
export const MAX_CHARS_PER_CONVERSATION = 400_000;
const MAX_SINGLE_MESSAGE_CHARS = 64_000;
const COMPACT_TRIGGER_MESSAGES = 14;
const COMPACT_TRIGGER_CHARS = 24_000;
const COMPACT_KEEP_RECENT = 6;

export class ConversationNotFoundError extends Error {
  constructor(conversationId: string) {
    super(`Conversa "${conversationId}" não encontrada.`);
    this.name = 'ConversationNotFoundError';
  }
}

export class ConversationFullError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConversationFullError';
  }
}

export interface StoredToolTrace {
  readonly name: string;
  readonly status: 'running' | 'ok' | 'repair';
  readonly summary: string;
}

export interface StoredUsageTrace {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd: number;
  readonly rounds: number;
}

export interface ConversationRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string | null;
  readonly editorialMode: EditorialMode;
  readonly archived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ConversationMessageRecord {
  readonly id: number;
  readonly conversationId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly tools: readonly StoredToolTrace[];
  readonly proposals: readonly ValidatedProposalPayload[];
  readonly usage: StoredUsageTrace | null;
  readonly createdAt: string;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  title TEXT,
  editorial_mode TEXT NOT NULL DEFAULT 'auto',
  archived INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  covered_until INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conversations_owner ON conversations (owner_id, archived, updated_at);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  tools_json TEXT NOT NULL DEFAULT '[]',
  proposals_json TEXT NOT NULL DEFAULT '[]',
  usage_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages (conversation_id, id);
`;

export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function deriveConversationTitle(firstPrompt: string): string {
  const cleaned = firstPrompt.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 64) {
    return cleaned || 'Conversa nova';
  }
  return `${cleaned.slice(0, 61).trimEnd()}...`;
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || raw.length === 0) {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function rowToConversation(row: Record<string, unknown>): ConversationRecord {
  const rawMode = row['editorial_mode'];
  return {
    id: String(row['id'] ?? ''),
    ownerId: String(row['owner_id'] ?? ''),
    title: typeof row['title'] === 'string' ? row['title'] : null,
    editorialMode: isEditorialMode(rawMode) ? rawMode : 'auto',
    archived: Number(row['archived'] ?? 0) !== 0,
    createdAt: String(row['created_at'] ?? ''),
    updatedAt: String(row['updated_at'] ?? ''),
  };
}

function rowToMessage(row: Record<string, unknown>): ConversationMessageRecord {
  const role = row['role'] === 'user' ? 'user' : 'assistant';
  return {
    id: Number(row['id'] ?? 0),
    conversationId: String(row['conversation_id'] ?? ''),
    role,
    content: String(row['content'] ?? ''),
    tools: parseJsonSafe<StoredToolTrace[]>(row['tools_json'], []),
    proposals: parseJsonSafe<ValidatedProposalPayload[]>(row['proposals_json'], []),
    usage: parseJsonSafe<StoredUsageTrace | null>(row['usage_json'], null),
    createdAt: String(row['created_at'] ?? ''),
  };
}

export class AIConversationHistoryStore {
  public readonly dbPath: string;
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(dbPath: string = '.local-data/ai-conversations.sqlite') {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      const parent = dirname(dbPath);
      mkdirSync(parent, { recursive: true, mode: 0o700 });
      try {
        chmodSync(parent, 0o700);
      } catch {
        // Ignora caso o FS não suporte chmod
      }
      const fd = openSync(
        dbPath,
        fsConstants.O_RDWR | fsConstants.O_CREAT | fsConstants.O_NOFOLLOW,
        0o600,
      );
      closeSync(fd);
      try {
        chmodSync(dbPath, 0o600);
      } catch {
        // Ignora caso o FS não suporte chmod
      }
    }

    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec(SCHEMA_SQL);
  }

  public close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }

  private nowIso(): string {
    return new Date().toISOString();
  }

  private assertOwnedRow(
    ownerId: string,
    conversationId: string,
    activeOnly = false,
  ): Record<string, unknown> {
    const stmt = this.db.prepare(
      'SELECT id, owner_id, title, editorial_mode, archived, summary, covered_until, created_at, updated_at FROM conversations WHERE id = ? AND owner_id = ?',
    );
    const row = stmt.get(conversationId, ownerId) as Record<string, unknown> | undefined;
    if (!row || (activeOnly && Number(row['archived'] ?? 0) !== 0)) {
      throw new ConversationNotFoundError(conversationId);
    }
    return row;
  }

  public create(
    ownerId: string,
    options: { readonly title?: string | null; readonly editorialMode?: EditorialMode } = {},
  ): ConversationRecord {
    const countRow = this.db
      .prepare('SELECT COUNT(*) AS total FROM conversations WHERE owner_id = ? AND archived = 0')
      .get(ownerId) as { total?: number } | undefined;
    if (Number(countRow?.total ?? 0) >= MAX_CONVERSATIONS_PER_OWNER) {
      throw new ConversationFullError(
        'Limite de conversas ativas atingido. Arquive uma conversa para iniciar outra.',
      );
    }

    const id = randomUUID();
    const now = this.nowIso();
    const title =
      typeof options.title === 'string' && options.title.trim().length > 0
        ? options.title.trim().slice(0, 120)
        : null;
    const editorialMode: EditorialMode = options.editorialMode ?? 'auto';

    this.db
      .prepare(
        'INSERT INTO conversations (id, owner_id, title, editorial_mode, archived, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
      )
      .run(id, ownerId, title, editorialMode, now, now);

    return {
      id,
      ownerId,
      title,
      editorialMode,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
  }

  public list(
    ownerId: string,
    options: { readonly archived?: boolean; readonly query?: string } = {},
  ): ConversationRecord[] {
    const archivedFlag = options.archived ? 1 : 0;
    const rows = this.db
      .prepare(
        'SELECT id, owner_id, title, editorial_mode, archived, created_at, updated_at FROM conversations WHERE owner_id = ? AND archived = ? ORDER BY updated_at DESC, created_at DESC',
      )
      .all(ownerId, archivedFlag) as Record<string, unknown>[];

    const conversations = rows.map(rowToConversation);
    const normalizedQuery = normalizeSearchText((options.query ?? '').trim());
    if (!normalizedQuery) {
      return conversations;
    }

    const msgStmt = this.db.prepare('SELECT content FROM messages WHERE conversation_id = ?');
    return conversations.filter((conv) => {
      if (normalizeSearchText(conv.title ?? 'Conversa nova').includes(normalizedQuery)) {
        return true;
      }
      const msgRows = msgStmt.all(conv.id) as Array<{ content?: string }>;
      return msgRows.some((m) => normalizeSearchText(String(m.content ?? '')).includes(normalizedQuery));
    });
  }

  public get(
    ownerId: string,
    conversationId: string,
    options: { readonly activeOnly?: boolean } = {},
  ): ConversationRecord {
    const row = this.assertOwnedRow(ownerId, conversationId, options.activeOnly ?? false);
    return rowToConversation(row);
  }

  public update(
    ownerId: string,
    conversationId: string,
    patch: {
      readonly title?: string | null;
      readonly editorialMode?: EditorialMode;
      readonly archived?: boolean;
    },
  ): ConversationRecord {
    const existing = rowToConversation(this.assertOwnedRow(ownerId, conversationId));
    const nextTitle =
      patch.title !== undefined
        ? patch.title === null
          ? null
          : patch.title.trim().slice(0, 120) || null
        : existing.title;
    const nextMode: EditorialMode = patch.editorialMode ?? existing.editorialMode;
    const nextArchived = patch.archived ?? existing.archived;
    const now = this.nowIso();

    this.db
      .prepare(
        'UPDATE conversations SET title = ?, editorial_mode = ?, archived = ?, updated_at = ? WHERE id = ? AND owner_id = ?',
      )
      .run(nextTitle, nextMode, nextArchived ? 1 : 0, now, conversationId, ownerId);

    return {
      ...existing,
      title: nextTitle,
      editorialMode: nextMode,
      archived: nextArchived,
      updatedAt: now,
    };
  }

  public setTitleIfEmpty(ownerId: string, conversationId: string, title: string): boolean {
    this.assertOwnedRow(ownerId, conversationId);
    const clean = title.trim().slice(0, 120);
    if (!clean) {
      return false;
    }
    const result = this.db
      .prepare('UPDATE conversations SET title = ? WHERE id = ? AND owner_id = ? AND title IS NULL')
      .run(clean, conversationId, ownerId);
    return Number(result.changes ?? 0) > 0;
  }

  public getMessages(ownerId: string, conversationId: string): ConversationMessageRecord[] {
    this.assertOwnedRow(ownerId, conversationId);
    const rows = this.db
      .prepare(
        'SELECT id, conversation_id, role, content, tools_json, proposals_json, usage_json, created_at FROM messages WHERE conversation_id = ? ORDER BY id ASC',
      )
      .all(conversationId) as Record<string, unknown>[];
    return rows.map(rowToMessage);
  }

  public appendMessage(
    ownerId: string,
    conversationId: string,
    input: {
      readonly role: 'user' | 'assistant';
      readonly content: string;
      readonly tools?: readonly StoredToolTrace[];
      readonly proposals?: readonly ValidatedProposalPayload[];
      readonly usage?: StoredUsageTrace | null;
    },
  ): ConversationMessageRecord {
    this.assertOwnedRow(ownerId, conversationId, input.role === 'user');

    const safeContent =
      input.content.length > MAX_SINGLE_MESSAGE_CHARS
        ? input.content.slice(0, MAX_SINGLE_MESSAGE_CHARS)
        : input.content;

    if (input.role === 'user') {
      const stats = this.db
        .prepare(
          'SELECT COUNT(*) AS msg_count, COALESCE(SUM(LENGTH(content)), 0) AS total_chars FROM messages WHERE conversation_id = ?',
        )
        .get(conversationId) as { msg_count?: number; total_chars?: number } | undefined;

      if (
        Number(stats?.msg_count ?? 0) >= MAX_MESSAGES_PER_CONVERSATION ||
        Number(stats?.total_chars ?? 0) + safeContent.length > MAX_CHARS_PER_CONVERSATION
      ) {
        throw new ConversationFullError(
          'Esta conversa ficou longa demais. Crie uma nova conversa para continuar.',
        );
      }
    }

    const now = this.nowIso();
    const toolsJson = JSON.stringify(input.tools ?? []);
    const proposalsJson = JSON.stringify(input.proposals ?? []);
    const usageJson = input.usage ? JSON.stringify(input.usage) : null;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const insertRes = this.db
        .prepare(
          'INSERT INTO messages (conversation_id, role, content, tools_json, proposals_json, usage_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(conversationId, input.role, safeContent, toolsJson, proposalsJson, usageJson, now);

      this.db
        .prepare('UPDATE conversations SET updated_at = ? WHERE id = ? AND owner_id = ?')
        .run(now, conversationId, ownerId);

      this.db.exec('COMMIT;');
      const id = Number(insertRes.lastInsertRowid ?? 0);
      return {
        id,
        conversationId,
        role: input.role,
        content: safeContent,
        tools: input.tools ?? [],
        proposals: input.proposals ?? [],
        usage: input.usage ?? null,
        createdAt: now,
      };
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public getContextForModel(
    ownerId: string,
    conversationId: string,
  ): {
    readonly summary: string | null;
    readonly messages: readonly ConversationMessageRecord[];
  } {
    const row = this.assertOwnedRow(ownerId, conversationId);
    const summary = typeof row['summary'] === 'string' ? row['summary'] : null;
    const coveredUntil = Number(row['covered_until'] ?? 0);

    const rows = this.db
      .prepare(
        'SELECT id, conversation_id, role, content, tools_json, proposals_json, usage_json, created_at FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id ASC',
      )
      .all(conversationId, coveredUntil) as Record<string, unknown>[];

    return {
      summary,
      messages: rows.map(rowToMessage),
    };
  }

  public setSummary(
    ownerId: string,
    conversationId: string,
    summary: string,
    coveredUntil: number,
  ): void {
    this.assertOwnedRow(ownerId, conversationId);
    this.db
      .prepare('UPDATE conversations SET summary = ?, covered_until = ? WHERE id = ? AND owner_id = ?')
      .run(summary, coveredUntil, conversationId, ownerId);
  }

  /**
   * Compactação sem perda (mesma regra do Karu): quando as mensagens ainda não cobertas
   * excedem o limite, gera resumo estruturado mantendo as 6 mais recentes intactas e sem apagar nada.
   */
  public compactIfNeeded(ownerId: string, conversationId: string): boolean {
    const { summary, messages } = this.getContextForModel(ownerId, conversationId);
    const totalChars = messages.reduce((acc, m) => acc + m.content.length, 0);
    if (messages.length <= COMPACT_TRIGGER_MESSAGES && totalChars <= COMPACT_TRIGGER_CHARS) {
      return false;
    }

    const splitAt = Math.max(0, messages.length - COMPACT_KEEP_RECENT);
    const toCover = messages.slice(0, splitAt);
    const lastCovered = toCover[toCover.length - 1];
    if (!lastCovered) {
      return false;
    }

    const lines: string[] = [];
    if (summary && summary.trim().length > 0) {
      lines.push(summary.trim());
    }
    for (const msg of toCover) {
      const who = msg.role === 'user' ? 'Usuário' : 'Assistente';
      const snippet = msg.content.replace(/\s+/g, ' ').trim().slice(0, 220);
      const proposalNote =
        msg.proposals.length > 0
          ? ` [propostas: ${msg.proposals.map((p) => p.action).join(', ')}]`
          : '';
      lines.push(`- ${who}: ${snippet}${proposalNote}`);
    }

    const nextSummary = lines.join('\n').slice(-6_000);
    this.setSummary(ownerId, conversationId, nextSummary, lastCovered.id);
    return true;
  }
}
