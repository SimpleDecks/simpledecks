import { describe, expect, it } from 'vitest';
import { loadWorkspace, saveWorkspace, type KeyValueStoreAdapter } from './local-store.js';
import { createSmartWorkspaceStore } from './server-store.js';
import { createDefaultWorkspaceSnapshot } from './workspace-ops.js';

function createMemoryAdapter(initial: Record<string, string> = {}): KeyValueStoreAdapter {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    async getItem(key: string): Promise<string | null> {
      return map.get(key) ?? null;
    },
    async setItem(key: string, value: string): Promise<void> {
      map.set(key, value);
    },
  };
}

describe('createSmartWorkspaceStore (Modelo 3 + Migração IndexedDB)', () => {
  it('usa o snapshot do servidor quando /api/workspace já está inicializado e persiste via PUT', async () => {
    const serverSnapshot = {
      ...createDefaultWorkspaceSnapshot(),
      selectedDeck: 'apresentacao-exemplo/arquitetura-sdd.mdx',
    };
    const putBodies: string[] = [];

    const mockFetch: typeof fetch = async (_input, init) => {
      if (init?.method === 'PUT') {
        putBodies.push(String(init.body ?? ''));
        return new Response(JSON.stringify({ ok: true, mode: 'filesystem+sqlite' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          mode: 'filesystem+sqlite',
          initialized: true,
          snapshot: serverSnapshot,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const handle = await createSmartWorkspaceStore({
      fallbackAdapter: createMemoryAdapter(),
      fetchImpl: mockFetch,
    });

    expect(handle.mode).toBe('filesystem+sqlite');
    expect(handle.migratedFromIndexedDb).toBe(false);

    const loaded = await loadWorkspace(handle.adapter);
    expect(loaded.selectedDeck).toBe('apresentacao-exemplo/arquitetura-sdd.mdx');

    await saveWorkspace(loaded, handle.adapter);
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0]).toContain('arquitetura-sdd.mdx');
  });

  it('migra automaticamente dados legados do IndexedDB quando o servidor local inicia vazio', async () => {
    const legacySnapshot = {
      ...createDefaultWorkspaceSnapshot(),
      deckSources: {
        ...createDefaultWorkspaceSnapshot().deckSources,
        'meu-projeto/antigo.mdx': '---\ntitle: Deck Antigo\n---\n\n# Preservado\n',
      },
      deckFolders: [
        ...createDefaultWorkspaceSnapshot().deckFolders,
        {
          id: 'proj-meu',
          name: 'meu-projeto',
          expanded: true,
          files: ['antigo.mdx'],
        },
      ],
    };

    const fallback = createMemoryAdapter({
      'workspace-v1': JSON.stringify(legacySnapshot),
    });
    const putBodies: string[] = [];

    const mockFetch: typeof fetch = async (_input, init) => {
      if (init?.method === 'PUT') {
        putBodies.push(String(init.body ?? ''));
        return new Response(JSON.stringify({ ok: true, mode: 'filesystem+sqlite' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          mode: 'filesystem+sqlite',
          initialized: false,
          snapshot: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const handle = await createSmartWorkspaceStore({
      fallbackAdapter: fallback,
      fetchImpl: mockFetch,
    });

    expect(handle.mode).toBe('filesystem+sqlite');
    expect(handle.migratedFromIndexedDb).toBe(true);

    const loaded = await loadWorkspace(handle.adapter);
    expect(loaded.deckSources['meu-projeto/antigo.mdx']).toContain('# Preservado');

    await saveWorkspace(loaded, handle.adapter);
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0]).toContain('meu-projeto/antigo.mdx');
  });

  it('faz fallback transparente para IndexedDB em modo VPS (browser-only) ou backend offline', async () => {
    const fallback = createMemoryAdapter();
    const vpsFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({ mode: 'browser-only', initialized: false, snapshot: null }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const vpsHandle = await createSmartWorkspaceStore({
      fallbackAdapter: fallback,
      fetchImpl: vpsFetch,
    });
    expect(vpsHandle.mode).toBe('browser-only');
    expect(vpsHandle.migratedFromIndexedDb).toBe(false);

    const offlineFetch: typeof fetch = async () => {
      throw new Error('ECONNREFUSED');
    };
    const offlineHandle = await createSmartWorkspaceStore({
      fallbackAdapter: fallback,
      fetchImpl: offlineFetch,
    });
    expect(offlineHandle.mode).toBe('browser-only');
  });

  it('permite trocar a pasta de trabalho ao vivo via switchWorkspaceDir e propaga erro de validação do servidor', async () => {
    const switchedSnapshot = {
      ...createDefaultWorkspaceSnapshot(),
      selectedDeck: 'apresentacao-exemplo/visao-geral.mdx',
    };

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/workspace/location') && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body ?? '{}')) as {
          path: string;
          copyCurrent: boolean;
        };
        if (payload.path === '/etc') {
          return new Response(
            JSON.stringify({ message: 'Diretório de sistema bloqueado.' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            mode: 'filesystem+sqlite',
            workspaceDir: '/tmp/simpledecks-novo',
            copiedFiles: payload.copyCurrent ? 3 : 0,
            initialized: true,
            snapshot: switchedSnapshot,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          mode: 'filesystem+sqlite',
          workspaceDir: '/tmp/simpledecks-antigo',
          initialized: true,
          snapshot: switchedSnapshot,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const handle = await createSmartWorkspaceStore({
      fallbackAdapter: createMemoryAdapter(),
      fetchImpl: mockFetch,
    });

    expect(handle.getWorkspaceDir()).toBe('/tmp/simpledecks-antigo');

    const bad = await handle.switchWorkspaceDir('/etc', false);
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errorMessage).toContain('bloqueado');
    }

    const ok = await handle.switchWorkspaceDir('~/SimpleDecks', true);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.workspaceDir).toBe('/tmp/simpledecks-novo');
      expect(ok.copiedFiles).toBe(3);
      expect(ok.initialized).toBe(true);
    }
    expect(handle.getWorkspaceDir()).toBe('/tmp/simpledecks-novo');
  });
});
