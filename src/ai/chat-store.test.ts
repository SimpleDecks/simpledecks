import { describe, expect, it } from 'vitest';
import type { KeyValueStoreAdapter } from '../storage/local-store.js';
import {
  compactMessagesForApi,
  loadChatSession,
  saveChatSession,
  type StoredChatMessage,
} from './chat-store.js';

function createMemoryAdapter(): KeyValueStoreAdapter {
  const map = new Map<string, string>();
  return {
    async getItem(key: string): Promise<string | null> {
      return map.get(key) ?? null;
    },
    async setItem(key: string, value: string): Promise<void> {
      map.set(key, value);
    },
  };
}

describe('AI Chat Store — Persistência local e compactação automática (Spec 03)', () => {
  it('persiste e restaura modo editorial, histórico, ferramentas e uso', async () => {
    const adapter = createMemoryAdapter();
    await saveChatSession(
      {
        schemaVersion: 2,
        editorialMode: 'executivo',
        messages: [
          { role: 'user', content: 'Crie um deck executivo' },
          {
            role: 'assistant',
            content: 'Deck criado com 0 erros.',
            tools: [{ name: 'propor_deck', status: 'ok', summary: '8 slides válidos' }],
            usage: {
              promptTokens: 1200,
              completionTokens: 450,
              totalTokens: 1650,
              estimatedCostUsd: 0.00028,
              rounds: 2,
            },
          },
        ],
      },
      adapter,
    );

    const loaded = await loadChatSession(adapter);
    expect(loaded.editorialMode).toBe('executivo');
    expect(loaded.messages).toHaveLength(2);
    expect(loaded.messages[1]?.tools?.[0]?.name).toBe('propor_deck');
    expect(loaded.messages[1]?.usage?.rounds).toBe(2);
  });

  it('compacta conversas longas preservando as últimas 6 mensagens intactas', () => {
    const longHistory: StoredChatMessage[] = [];
    for (let i = 1; i <= 18; i += 1) {
      longHistory.push({
        role: i % 2 === 1 ? 'user' : 'assistant',
        content: `Mensagem de teste número ${i} sobre arquitetura de apresentações.`,
      });
    }

    const compacted = compactMessagesForApi(longHistory);
    expect(compacted).toHaveLength(7); // 1 resumo + 6 recentes intactas
    expect(compacted[0]?.content).toContain('Resumo compactado das 12 mensagens anteriores');
    expect(compacted[1]?.content).toContain('número 13');
    expect(compacted[6]?.content).toContain('número 18');
  });
});
