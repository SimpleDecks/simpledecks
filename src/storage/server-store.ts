import {
  createIndexedDbAdapter,
  type KeyValueStoreAdapter,
} from './local-store.js';

export type WorkspacePersistenceMode = 'filesystem+sqlite' | 'browser-only';

interface ServerWorkspaceGetPayload {
  readonly mode?: unknown;
  readonly initialized?: unknown;
  readonly snapshot?: unknown;
}

export interface WorkspaceStoreHandle {
  readonly mode: WorkspacePersistenceMode;
  readonly adapter: KeyValueStoreAdapter;
  readonly migratedFromIndexedDb: boolean;
}

export interface SmartWorkspaceStoreOptions {
  readonly fallbackAdapter?: KeyValueStoreAdapter;
  readonly fetchImpl?: typeof fetch;
  readonly apiBase?: string;
}

function isServerPayload(value: unknown): value is ServerWorkspaceGetPayload {
  return typeof value === 'object' && value !== null;
}

/**
 * Seleciona automaticamente a persistência do estúdio (ADR-005 / Modelo 3):
 * - Em modo local (`GET /api/workspace` → `filesystem+sqlite`): lê e grava
 *   diretamente na pasta real do servidor + SQLite auxiliar, migrando sem perda
 *   eventuais dados existentes no IndexedDB na primeira execução.
 * - Em modo VPS pública (`browser-only`) ou offline: usa IndexedDB no navegador.
 */
export async function createSmartWorkspaceStore(
  options: SmartWorkspaceStoreOptions = {},
): Promise<WorkspaceStoreHandle> {
  const fallback = options.fallbackAdapter ?? createIndexedDbAdapter();
  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  const apiBase = (options.apiBase ?? '').replace(/\/+$/, '');

  if (!fetchFn) {
    return { mode: 'browser-only', adapter: fallback, migratedFromIndexedDb: false };
  }

  let initialPayload: ServerWorkspaceGetPayload | null = null;
  try {
    const res = await fetchFn(`${apiBase}/api/workspace`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const parsed: unknown = await res.json();
      if (isServerPayload(parsed) && parsed.mode === 'filesystem+sqlite') {
        initialPayload = parsed;
      }
    }
  } catch {
    // Backend indisponível (ex.: vite dev isolado) -> fallback transparente para IndexedDB
  }

  if (!initialPayload) {
    return { mode: 'browser-only', adapter: fallback, migratedFromIndexedDb: false };
  }

  let initialConsumed = false;
  let migratedFromIndexedDb = false;
  let writeChain: Promise<void> = Promise.resolve();

  // Pré-verifica migração de dados legados do IndexedDB se o servidor ainda está vazio
  let initialSerialized: string | null = null;
  if (initialPayload.initialized === true && initialPayload.snapshot !== null && initialPayload.snapshot !== undefined) {
    initialSerialized = JSON.stringify(initialPayload.snapshot);
  } else {
    const legacyRaw = await fallback.getItem('workspace-v1').catch(() => null);
    if (legacyRaw) {
      initialSerialized = legacyRaw;
      migratedFromIndexedDb = true;
    }
  }

  const adapter: KeyValueStoreAdapter = {
    async getItem(key: string): Promise<string | null> {
      if (!initialConsumed) {
        initialConsumed = true;
        return initialSerialized;
      }
      try {
        const res = await fetchFn(`${apiBase}/api/workspace`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const parsed: unknown = await res.json();
          if (
            isServerPayload(parsed) &&
            parsed.mode === 'filesystem+sqlite' &&
            parsed.initialized === true &&
            parsed.snapshot !== null &&
            parsed.snapshot !== undefined
          ) {
            return JSON.stringify(parsed.snapshot);
          }
        }
      } catch {
        // Fallback de leitura em caso de queda momentânea
      }
      return fallback.getItem(key);
    },

    async setItem(key: string, value: string): Promise<void> {
      const task = writeChain.then(async () => {
        try {
          const res = await fetchFn(`${apiBase}/api/workspace`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: value,
          });
          if (!res.ok) {
            await fallback.setItem(key, value);
          }
        } catch {
          await fallback.setItem(key, value);
        }
      });
      writeChain = task.catch(() => undefined);
      await task;
    },
  };

  return {
    mode: 'filesystem+sqlite',
    adapter,
    migratedFromIndexedDb,
  };
}
