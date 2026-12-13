import { EDITORIAL_DECKS } from '../ui/editorial-decks.js';
import { BUILTIN_LAYOUT_SOURCES } from '../domain/index.js';
import {
  consolidateWorkspaceLayouts,
  createDefaultWorkspaceSnapshot,
  organizeLayoutsByProject,
  type WorkspaceSnapshot,
  type ExplorerFolder,
} from './workspace-ops.js';

export interface KeyValueStoreAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const DB_NAME = 'simpledeck-web-studio';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const WORKSPACE_KEY = 'workspace-v1';

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Falha ao abrir IndexedDB.'));
  });
}

export function createIndexedDbAdapter(): KeyValueStoreAdapter {
  const memoryFallback = new Map<string, string>();

  return {
    async getItem(key: string): Promise<string | null> {
      if (typeof indexedDB === 'undefined') {
        return memoryFallback.get(key) ?? null;
      }
      try {
        const db = await openIndexedDb();
        return await new Promise<string | null>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
          req.onerror = () => reject(req.error ?? new Error('Erro de leitura IndexedDB.'));
        });
      } catch {
        return memoryFallback.get(key) ?? null;
      }
    },

    async setItem(key: string, value: string): Promise<void> {
      memoryFallback.set(key, value);
      if (typeof indexedDB === 'undefined') {
        return;
      }
      try {
        const db = await openIndexedDb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          const req = store.put(value, key);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error ?? new Error('Erro de escrita IndexedDB.'));
        });
      } catch {
        // Fallback em memória já preservou o valor
      }
    },
  };
}

function isValidWorkspace(candidate: unknown): candidate is WorkspaceSnapshot {
  if (typeof candidate !== 'object' || candidate === null) {
    return false;
  }
  const obj = candidate as Record<string, unknown>;
  return (
    obj['schemaVersion'] === 1 &&
    (obj['locale'] === 'pt' || obj['locale'] === 'en') &&
    Array.isArray(obj['deckFolders']) &&
    Array.isArray(obj['layoutFolders']) &&
    typeof obj['deckSources'] === 'object' &&
    obj['deckSources'] !== null &&
    typeof obj['layoutSources'] === 'object' &&
    obj['layoutSources'] !== null &&
    typeof obj['selectedDeck'] === 'string' &&
    typeof obj['selectedLayout'] === 'string'
  );
}

function addCatalogFiles(
  folders: readonly ExplorerFolder[], target: ExplorerFolder, files: readonly string[],
): readonly ExplorerFolder[] {
  const existing = folders.find((folder) => folder.id === target.id);
  if (!existing) return [...folders, { ...target, files }];
  return folders.map((folder) => folder === existing
    ? { ...folder, files: [...new Set([...folder.files, ...files])] }
    : folder);
}

export async function loadWorkspace(
  adapter: KeyValueStoreAdapter = createIndexedDbAdapter(),
): Promise<WorkspaceSnapshot> {
  const defaults = createDefaultWorkspaceSnapshot();
  const raw = await adapter.getItem(WORKSPACE_KEY);
  if (!raw) {
    return defaults;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidWorkspace(parsed)) {
      return defaults;
    }

    const renamedBuiltins = new Set(
      Array.isArray(parsed.renamedBuiltinLayouts) ? parsed.renamedBuiltinLayouts : [],
    );
    const activeBuiltins: Record<string, string> = {};
    for (const [name, src] of Object.entries(BUILTIN_LAYOUT_SOURCES)) {
      if (!renamedBuiltins.has(name)) {
        activeBuiltins[name] = src;
      }
    }
    const layoutSources = { ...activeBuiltins, ...parsed.layoutSources };
    if (parsed.catalogVersion === 3) {
      const listed = new Set(parsed.layoutFolders.flatMap((folder) => folder.files));
      const missingBuiltins = Object.keys(activeBuiltins).filter((name) => !listed.has(name));
      if (missingBuiltins.length === 0) {
        return { ...parsed, layoutSources };
      }
      const libFolder = defaults.layoutFolders[0];
      return {
        ...parsed,
        layoutSources,
        layoutFolders: libFolder
          ? addCatalogFiles(parsed.layoutFolders, libFolder, missingBuiltins)
          : parsed.layoutFolders,
      };
    }

    if (parsed.catalogVersion === 2) {
      return organizeLayoutsByProject({ ...parsed, layoutSources });
    }

    let migrated: WorkspaceSnapshot = { ...parsed, layoutSources };

    if (parsed.catalogVersion !== 1) {
      const templateFolder = defaults.deckFolders.find((folder) => folder.id === 'proj-templates');
      const deckNames = Object.keys(EDITORIAL_DECKS).map((key) =>
        key.slice('modelos-prontos/'.length),
      );
      migrated = {
        ...migrated,
        deckSources: { ...EDITORIAL_DECKS, ...migrated.deckSources },
        deckFolders: templateFolder
          ? addCatalogFiles(migrated.deckFolders, templateFolder, deckNames)
          : migrated.deckFolders,
      };
    }

    return consolidateWorkspaceLayouts(migrated);
  } catch {
    return defaults;
  }
}

export async function saveWorkspace(
  snapshot: WorkspaceSnapshot,
  adapter: KeyValueStoreAdapter = createIndexedDbAdapter(),
): Promise<void> {
  await adapter.setItem(WORKSPACE_KEY, JSON.stringify(snapshot));
}
