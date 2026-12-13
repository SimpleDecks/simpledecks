import {
  createIndexedDbAdapter,
  type KeyValueStoreAdapter,
} from './local-store.js';

export type WorkspacePersistenceMode = 'filesystem+sqlite' | 'browser-only';

interface ServerWorkspaceGetPayload {
  readonly mode?: unknown;
  readonly workspaceDir?: unknown;
  readonly initialized?: unknown;
  readonly snapshot?: unknown;
}

interface ServerSwitchPayload {
  readonly ok?: unknown;
  readonly workspaceDir?: unknown;
  readonly copiedFiles?: unknown;
  readonly initialized?: unknown;
  readonly snapshot?: unknown;
  readonly message?: unknown;
}

export type SwitchWorkspaceLocationResult =
  | {
      readonly ok: true;
      readonly workspaceDir: string;
      readonly copiedFiles: number;
      readonly initialized: boolean;
      readonly serializedSnapshot: string | null;
    }
  | {
      readonly ok: false;
      readonly errorMessage: string;
    };

export interface WorkspaceStoreHandle {
  readonly mode: WorkspacePersistenceMode;
  readonly adapter: KeyValueStoreAdapter;
  readonly migratedFromIndexedDb: boolean;
  getWorkspaceDir(): string | null;
  switchWorkspaceDir(
    rawPath: string,
    copyCurrent: boolean,
  ): Promise<SwitchWorkspaceLocationResult>;
}

export interface SmartWorkspaceStoreOptions {
  readonly fallbackAdapter?: KeyValueStoreAdapter;
  readonly fetchImpl?: typeof fetch;
  readonly apiBase?: string;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Seleciona automaticamente a persistência do estúdio (ADR-005 / Modelo 3):
 * - Em modo local (`GET /api/workspace` → `filesystem+sqlite`): lê e grava
 *   diretamente na pasta real do servidor + SQLite auxiliar (`<pasta>/.simpledecks/state.sqlite`),
 *   migrando sem perda eventuais dados existentes no IndexedDB na primeira execução
 *   e permitindo trocar a pasta de trabalho ao vivo pela interface.
 * - Em modo VPS pública (`browser-only`) ou offline: usa IndexedDB no navegador.
 */
export async function createSmartWorkspaceStore(
  options: SmartWorkspaceStoreOptions = {},
): Promise<WorkspaceStoreHandle> {
  const fallback = options.fallbackAdapter ?? createIndexedDbAdapter();
  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  const apiBase = (options.apiBase ?? '').replace(/\/+$/, '');

  const browserOnlyHandle: WorkspaceStoreHandle = {
    mode: 'browser-only',
    adapter: fallback,
    migratedFromIndexedDb: false,
    getWorkspaceDir: () => null,
    switchWorkspaceDir: async () => ({
      ok: false,
      errorMessage: 'Troca de pasta de trabalho disponível apenas em modo local.',
    }),
  };

  if (!fetchFn) {
    return browserOnlyHandle;
  }
  const activeFetch: typeof fetch = fetchFn;

  let initialPayload: ServerWorkspaceGetPayload | null = null;
  try {
    const res = await fetchFn(`${apiBase}/api/workspace`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const parsed: unknown = await res.json();
      if (isObjectRecord(parsed) && parsed['mode'] === 'filesystem+sqlite') {
        initialPayload = parsed as ServerWorkspaceGetPayload;
      }
    }
  } catch {
    // Backend indisponível (ex.: vite dev isolado) -> fallback transparente para IndexedDB
  }

  if (!initialPayload) {
    return browserOnlyHandle;
  }

  let currentWorkspaceDir: string | null =
    typeof initialPayload.workspaceDir === 'string' ? initialPayload.workspaceDir : null;
  let initialConsumed = false;
  let migratedFromIndexedDb = false;
  let writeChain: Promise<void> = Promise.resolve();

  // Pré-verifica migração de dados legados do IndexedDB se o servidor ainda está vazio
  let initialSerialized: string | null = null;
  if (
    initialPayload.initialized === true &&
    initialPayload.snapshot !== null &&
    initialPayload.snapshot !== undefined
  ) {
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
          if (isObjectRecord(parsed) && parsed['mode'] === 'filesystem+sqlite') {
            if (typeof parsed['workspaceDir'] === 'string') {
              currentWorkspaceDir = parsed['workspaceDir'];
            }
            if (
              parsed['initialized'] === true &&
              parsed['snapshot'] !== null &&
              parsed['snapshot'] !== undefined
            ) {
              return JSON.stringify(parsed['snapshot']);
            }
            return null;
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

  async function switchWorkspaceDir(
    rawPath: string,
    copyCurrent: boolean,
  ): Promise<SwitchWorkspaceLocationResult> {
    // Aguarda qualquer gravação pendente concluir antes de trocar a pasta
    await writeChain;
    try {
      const res = await activeFetch(`${apiBase}/api/workspace/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: rawPath, copyCurrent }),
      });
      const parsed: unknown = await res.json().catch(() => null);
      const body: ServerSwitchPayload = isObjectRecord(parsed)
        ? (parsed as ServerSwitchPayload)
        : {};
      if (!res.ok || body.ok !== true || typeof body.workspaceDir !== 'string') {
        const msg =
          typeof body.message === 'string' && body.message.trim().length > 0
            ? body.message
            : 'Não foi possível alterar a pasta de trabalho.';
        return { ok: false, errorMessage: msg };
      }

      currentWorkspaceDir = body.workspaceDir;
      const initialized = body.initialized === true;
      const serializedSnapshot =
        initialized && body.snapshot !== null && body.snapshot !== undefined
          ? JSON.stringify(body.snapshot)
          : null;
      return {
        ok: true,
        workspaceDir: body.workspaceDir,
        copiedFiles: typeof body.copiedFiles === 'number' ? body.copiedFiles : 0,
        initialized,
        serializedSnapshot,
      };
    } catch {
      return {
        ok: false,
        errorMessage: 'Falha de comunicação com o servidor local ao alterar a pasta de trabalho.',
      };
    }
  }

  return {
    mode: 'filesystem+sqlite',
    adapter,
    migratedFromIndexedDb,
    getWorkspaceDir: () => currentWorkspaceDir,
    switchWorkspaceDir,
  };
}
