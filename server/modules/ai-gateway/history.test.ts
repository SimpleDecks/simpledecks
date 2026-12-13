import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AIConversationHistoryStore,
  ConversationNotFoundError,
  deriveConversationTitle,
} from './history.js';

describe('AIConversationHistoryStore — Histórico SQLite Padrão Karu (Spec 03)', () => {
  const stores: AIConversationHistoryStore[] = [];
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const store of stores.splice(0)) {
      store.close();
    }
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function openMemoryStore(): AIConversationHistoryStore {
    const store = new AIConversationHistoryStore(':memory:');
    stores.push(store);
    return store;
  }

  it('isola conversas por dono, suporta busca normalizada sem acentos e arquivamento', () => {
    const store = openMemoryStore();
    const convA = store.create('usuario1', {
      title: 'História da Inteligência Artificial',
      editorialMode: 'didatico',
    });
    store.appendMessage('usuario1', convA.id, {
      role: 'user',
      content: 'Monte 8 slides sobre a evolução das redes neurais',
    });
    store.appendMessage('usuario1', convA.id, {
      role: 'assistant',
      content: 'Proposta validada com 0 erros.',
      tools: [{ name: 'propor_deck', status: 'ok', summary: '8 slides válidos' }],
      usage: {
        promptTokens: 500,
        completionTokens: 250,
        totalTokens: 750,
        estimatedCostUsd: 0.00015,
        rounds: 2,
      },
    });

    // Outro usuário não enxerga nem consegue acessar a conversa
    expect(store.list('usuario2')).toHaveLength(0);
    expect(() => store.get('usuario2', convA.id)).toThrow(ConversationNotFoundError);

    // Busca sem acento no título e no conteúdo das mensagens
    expect(store.list('usuario1', { query: 'inteligencia' })).toHaveLength(1);
    expect(store.list('usuario1', { query: 'evolucao' })).toHaveLength(1);
    expect(store.list('usuario1', { query: 'inexistente' })).toHaveLength(0);

    // Mensagens preservam trilha completa de ferramentas e uso
    const msgs = store.getMessages('usuario1', convA.id);
    expect(msgs).toHaveLength(2);
    expect(msgs[1]?.tools[0]?.name).toBe('propor_deck');
    expect(msgs[1]?.usage?.rounds).toBe(2);

    // Arquivamento move da lista ativa para arquivadas sem apagar dados
    store.update('usuario1', convA.id, { archived: true });
    expect(store.list('usuario1', { archived: false })).toHaveLength(0);
    expect(store.list('usuario1', { archived: true })).toHaveLength(1);
    expect(store.getMessages('usuario1', convA.id)).toHaveLength(2);
  });

  it('compacta conversas longas sem apagar mensagens originais do SQLite', () => {
    const store = openMemoryStore();
    const conv = store.create('local-user');

    for (let i = 1; i <= 18; i += 1) {
      store.appendMessage('local-user', conv.id, {
        role: i % 2 === 1 ? 'user' : 'assistant',
        content: `Turno ${i} refinando apresentação sobre arquitetura distribuída.`,
      });
    }

    const compacted = store.compactIfNeeded('local-user', conv.id);
    expect(compacted).toBe(true);

    // getMessages ainda retorna todas as 18 mensagens originais (nada apagado)
    expect(store.getMessages('local-user', conv.id)).toHaveLength(18);

    // getContextForModel retorna resumo + apenas as 6 mensagens recentes
    const ctx = store.getContextForModel('local-user', conv.id);
    expect(ctx.summary).toContain('Turno 1');
    expect(ctx.summary).toContain('Turno 12');
    expect(ctx.messages).toHaveLength(6);
    expect(ctx.messages[0]?.content).toContain('Turno 13');
    expect(ctx.messages[5]?.content).toContain('Turno 18');
  });

  it('cria arquivo SQLite em disco com permissão 0600 e deriva títulos limpos', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sd-history-'));
    tempDirs.push(dir);
    const dbFile = join(dir, 'nested', 'ai-conversations.sqlite');

    const store = new AIConversationHistoryStore(dbFile);
    stores.push(store);

    const mode = statSync(dbFile).mode & 0o777;
    expect(mode).toBe(0o600);
    expect(deriveConversationTitle('   Crie uma   apresentação  sobre  SQLite  ')).toBe(
      'Crie uma apresentação sobre SQLite',
    );
  });
});
