import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants as fsConstants,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BUILTIN_LAYOUT_SOURCES } from '../../../src/domain/index.js';
import type {
  ExplorerFolder,
  TrashedItem,
  WorkspaceSnapshot,
} from '../../../src/storage/workspace-ops.js';

export const LAYOUT_LIBRARY_FOLDER_ID = 'layouts-simpledeck';
export const WORKSPACE_STATE_SUBDIR = '.simpledecks';
export const WORKSPACE_STATE_FILENAME = 'state.sqlite';
export const MAX_WORKSPACE_PAYLOAD_BYTES = 8 * 1024 * 1024; // 8 MB
const SHARED_LAYOUTS_DIR = '_layouts';
const SAFE_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,119}$/;

const BLOCKED_SYSTEM_ROOTS = [
  '/etc',
  '/usr',
  '/bin',
  '/sbin',
  '/lib',
  '/lib64',
  '/proc',
  '/sys',
  '/dev',
  '/boot',
  '/root',
  '/run',
];

const BLOCKED_HOME_SUBDIRS = ['.ssh', '.gnupg', '.aws', '.kube', '.config/gh'];

export function expandUserPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed === '~') {
    return homedir();
  }
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return join(homedir(), trimmed.slice(2));
  }
  return trimmed;
}

export function validateWorkspaceDirectoryPath(rawPath: string): string {
  if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
    throw new WorkspaceValidationError('Informe o caminho da pasta de trabalho.');
  }
  if (rawPath.includes('\0')) {
    throw new WorkspaceValidationError('Caminho inválido (caractere nulo detectado).');
  }
  const expanded = expandUserPath(rawPath);
  const resolved = resolve(expanded);
  const home = resolve(homedir());

  if (resolved === sep || resolved === '/') {
    throw new WorkspaceValidationError('A raiz do sistema ("/") não pode ser usada como pasta de trabalho.');
  }
  if (resolved === home) {
    throw new WorkspaceValidationError(
      'Escolha uma subpasta dedicada (ex.: ~/SimpleDecks) em vez da pasta pessoal inteira.',
    );
  }
  for (const sysRoot of BLOCKED_SYSTEM_ROOTS) {
    if (resolved === sysRoot || resolved.startsWith(`${sysRoot}${sep}`)) {
      throw new WorkspaceValidationError(
        `Diretório de sistema bloqueado como pasta de trabalho: "${sysRoot}".`,
      );
    }
  }
  for (const sensitive of BLOCKED_HOME_SUBDIRS) {
    const blockedAbs = resolve(join(home, sensitive));
    if (resolved === blockedAbs || resolved.startsWith(`${blockedAbs}${sep}`)) {
      throw new WorkspaceValidationError(
        `Pasta sensível bloqueada como pasta de trabalho: "~/${sensitive}".`,
      );
    }
  }

  if (existsSync(resolved)) {
    const stat = statSync(resolved);
    if (!stat.isDirectory()) {
      throw new WorkspaceValidationError('O caminho informado existe, mas não é uma pasta.');
    }
    const realResolved = realpathSync(resolved);
    if (realResolved === sep || realResolved === '/' || realResolved === home) {
      throw new WorkspaceValidationError('O caminho informado aponta para uma raiz bloqueada.');
    }
    for (const sysRoot of BLOCKED_SYSTEM_ROOTS) {
      if (realResolved === sysRoot || realResolved.startsWith(`${sysRoot}${sep}`)) {
        throw new WorkspaceValidationError(
          `O caminho informado aponta para diretório de sistema bloqueado: "${sysRoot}".`,
        );
      }
    }
    for (const sensitive of BLOCKED_HOME_SUBDIRS) {
      const blockedAbs = resolve(join(home, sensitive));
      if (realResolved === blockedAbs || realResolved.startsWith(`${blockedAbs}${sep}`)) {
        throw new WorkspaceValidationError(
          `O caminho informado aponta para pasta sensível bloqueada: "~/${sensitive}".`,
        );
      }
    }
  }

  return resolved;
}

export class WorkspaceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceValidationError';
  }
}

export interface WorkspaceStats {
  readonly deckCount: number;
  readonly customLayoutCount: number;
  readonly trashCount: number;
}

export interface LoadedWorkspaceResult {
  readonly initialized: boolean;
  readonly snapshot: WorkspaceSnapshot | null;
  readonly updatedAt: string | null;
  readonly stats: WorkspaceStats;
}

export interface SavedWorkspaceResult {
  readonly updatedAt: string;
  readonly stats: WorkspaceStats;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS workspace_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  schema_version INTEGER NOT NULL DEFAULT 1,
  catalog_version INTEGER,
  locale TEXT NOT NULL DEFAULT 'pt',
  editor_open INTEGER NOT NULL DEFAULT 0,
  selected_deck TEXT NOT NULL DEFAULT '',
  selected_layout TEXT NOT NULL DEFAULT 'default.mdl',
  deck_folders_json TEXT NOT NULL DEFAULT '[]',
  layout_folders_json TEXT NOT NULL DEFAULT '[]',
  renamed_builtins_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS managed_files (
  rel_path TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('deck', 'layout')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trash_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  payload_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trash_deleted_at ON trash_items (deleted_at DESC);
`;

function isSafeSegment(segment: string): boolean {
  if (!SAFE_SEGMENT_PATTERN.test(segment)) {
    return false;
  }
  if (segment === '.' || segment === '..' || segment.includes('..')) {
    return false;
  }
  if (segment.includes('/') || segment.includes('\\') || segment.includes('\0')) {
    return false;
  }
  if (segment.endsWith(' ') || segment.endsWith('.')) {
    return false;
  }
  return true;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  for (const val of Object.values(value)) {
    if (typeof val !== 'string') {
      return false;
    }
  }
  return true;
}

function isValidFolder(value: unknown): value is ExplorerFolder {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj['id'] === 'string' &&
    obj['id'].trim().length > 0 &&
    typeof obj['name'] === 'string' &&
    obj['name'].trim().length > 0 &&
    typeof obj['expanded'] === 'boolean' &&
    Array.isArray(obj['files']) &&
    obj['files'].every((item) => typeof item === 'string')
  );
}

function isValidTrashedItem(value: unknown): value is TrashedItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj['id'] === 'string' &&
    obj['id'].length > 0 &&
    typeof obj['kind'] === 'string' &&
    typeof obj['deletedAt'] === 'string'
  );
}

export function validateWorkspaceSnapshot(candidate: unknown): WorkspaceSnapshot {
  if (typeof candidate !== 'object' || candidate === null) {
    throw new WorkspaceValidationError('Payload de workspace inválido: objeto esperado.');
  }
  const obj = candidate as Record<string, unknown>;
  if (obj['schemaVersion'] !== 1) {
    throw new WorkspaceValidationError('schemaVersion inválido (esperado 1).');
  }
  if (obj['locale'] !== 'pt' && obj['locale'] !== 'en') {
    throw new WorkspaceValidationError('locale inválido (esperado "pt" ou "en").');
  }
  if (typeof obj['editorOpen'] !== 'boolean') {
    throw new WorkspaceValidationError('editorOpen inválido (esperado boolean).');
  }
  if (!Array.isArray(obj['deckFolders']) || !obj['deckFolders'].every(isValidFolder)) {
    throw new WorkspaceValidationError('deckFolders inválido.');
  }
  if (!Array.isArray(obj['layoutFolders']) || !obj['layoutFolders'].every(isValidFolder)) {
    throw new WorkspaceValidationError('layoutFolders inválido.');
  }
  if (!isStringRecord(obj['deckSources'])) {
    throw new WorkspaceValidationError('deckSources inválido.');
  }
  if (!isStringRecord(obj['layoutSources'])) {
    throw new WorkspaceValidationError('layoutSources inválido.');
  }
  if (typeof obj['selectedDeck'] !== 'string' || typeof obj['selectedLayout'] !== 'string') {
    throw new WorkspaceValidationError('selectedDeck / selectedLayout inválidos.');
  }

  const trashRaw = obj['trash'];
  if (trashRaw !== undefined && (!Array.isArray(trashRaw) || !trashRaw.every(isValidTrashedItem))) {
    throw new WorkspaceValidationError('trash inválido.');
  }

  const renamedRaw = obj['renamedBuiltinLayouts'];
  if (
    renamedRaw !== undefined &&
    (!Array.isArray(renamedRaw) || !renamedRaw.every((x) => typeof x === 'string'))
  ) {
    throw new WorkspaceValidationError('renamedBuiltinLayouts inválido.');
  }

  const catalogVersion = obj['catalogVersion'];
  if (
    catalogVersion !== undefined &&
    catalogVersion !== 1 &&
    catalogVersion !== 2 &&
    catalogVersion !== 3
  ) {
    throw new WorkspaceValidationError('catalogVersion inválido.');
  }

  // Valida todas as chaves de deck e layout contra path traversal antes de tocar disco
  for (const deckKey of Object.keys(obj['deckSources'])) {
    parseDeckKey(deckKey);
  }
  for (const layoutName of Object.keys(obj['layoutSources'])) {
    validateLayoutFileName(layoutName);
  }
  for (const folder of obj['deckFolders']) {
    if (!isSafeSegment(folder.name)) {
      throw new WorkspaceValidationError(`Nome de pasta de projeto inválido: "${folder.name}".`);
    }
  }

  return {
    schemaVersion: 1,
    ...(catalogVersion !== undefined ? { catalogVersion } : {}),
    locale: obj['locale'],
    editorOpen: obj['editorOpen'],
    deckFolders: obj['deckFolders'],
    layoutFolders: obj['layoutFolders'],
    deckSources: obj['deckSources'],
    layoutSources: obj['layoutSources'],
    selectedDeck: obj['selectedDeck'],
    selectedLayout: obj['selectedLayout'],
    ...(trashRaw !== undefined ? { trash: trashRaw } : {}),
    ...(renamedRaw !== undefined ? { renamedBuiltinLayouts: renamedRaw } : {}),
  };
}

function parseDeckKey(deckKey: string): { readonly folderName: string; readonly fileName: string } {
  const parts = deckKey.split('/');
  if (parts.length !== 2) {
    throw new WorkspaceValidationError(`Chave de apresentação inválida: "${deckKey}".`);
  }
  const folderName = parts[0] ?? '';
  const fileName = parts[1] ?? '';
  if (!isSafeSegment(folderName) || !isSafeSegment(fileName)) {
    throw new WorkspaceValidationError(`Caminho de apresentação bloqueado: "${deckKey}".`);
  }
  if (!fileName.toLowerCase().endsWith('.mdx')) {
    throw new WorkspaceValidationError(`Apresentação deve terminar com .mdx: "${deckKey}".`);
  }
  if (folderName === SHARED_LAYOUTS_DIR) {
    throw new WorkspaceValidationError(`Nome de pasta reservado: "${folderName}".`);
  }
  return { folderName, fileName };
}

function validateLayoutFileName(layoutName: string): void {
  if (!isSafeSegment(layoutName) || !layoutName.toLowerCase().endsWith('.mdl')) {
    throw new WorkspaceValidationError(`Nome de layout inválido: "${layoutName}".`);
  }
}

function ensurePrivateDbFile(dbPath: string): void {
  const dir = dirname(dbPath);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(dir, 0o700);
  } catch {
    // Melhor esforço em sistemas de arquivos sem suporte POSIX completo
  }
  const fd = openSync(dbPath, fsConstants.O_CREAT | fsConstants.O_RDWR, 0o600);
  closeSync(fd);
  try {
    chmodSync(dbPath, 0o600);
  } catch {
    // Melhor esforço
  }
}

function isUnchangedBuiltinLayout(name: string, content: string): boolean {
  return name in BUILTIN_LAYOUT_SOURCES && BUILTIN_LAYOUT_SOURCES[name] === content;
}

function makeFolderId(prefix: 'proj' | 'layout-proj', folderName: string): string {
  const slug = folderName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${prefix}-${slug || 'pasta'}`;
}

export interface LocalWorkspaceStoreOptions {
  readonly workspaceDir: string;
  readonly stateDbPath?: string | null;
}

/**
 * Armazenamento local Modelo 3 (ADR-005):
 * - Apresentações (.mdx) e layouts customizados (.mdl) vivem como arquivos reais
 *   em `workspaceDir` (compatíveis com Git, Syncthing, editores e agentes de IA).
 * - Metadados das pastas, seleção ativa, preferências, Lixeira e índice de arquivos
 *   gerenciados vivem em SQLite nativo (`<workspaceDir>/.simpledecks/state.sqlite`,
 *   estilo `.obsidian/`, WAL, 0600).
 */
export class LocalWorkspaceStore {
  private readonly workspaceDir: string;
  private readonly realWorkspaceRoot: string;
  private readonly stateDbPath: string;
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(options: LocalWorkspaceStoreOptions) {
    this.workspaceDir = resolve(expandUserPath(options.workspaceDir));
    mkdirSync(this.workspaceDir, { recursive: true, mode: 0o700 });
    this.realWorkspaceRoot = realpathSync(this.workspaceDir);

    const resolvedStateDbPath =
      options.stateDbPath && options.stateDbPath.trim().length > 0
        ? options.stateDbPath.trim()
        : join(this.realWorkspaceRoot, WORKSPACE_STATE_SUBDIR, WORKSPACE_STATE_FILENAME);
    this.stateDbPath = resolvedStateDbPath;

    if (resolvedStateDbPath !== ':memory:') {
      ensurePrivateDbFile(resolve(resolvedStateDbPath));
    }
    this.db = new DatabaseSync(resolvedStateDbPath);
    if (resolvedStateDbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA_SQL);
  }

  public getWorkspaceDir(): string {
    return this.workspaceDir;
  }

  public getStateDbPath(): string {
    return this.stateDbPath;
  }

  public close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }

  private assertWithinRoot(targetPath: string): string {
    const resolved = resolve(targetPath);
    if (resolved !== this.realWorkspaceRoot && !resolved.startsWith(`${this.realWorkspaceRoot}${sep}`)) {
      throw new WorkspaceValidationError('Caminho fora da pasta do workspace foi bloqueado.');
    }

    // Verifica que nenhum ancestral já existente dentro do root é symlink apontando para fora
    const rel = relative(this.realWorkspaceRoot, resolved);
    const segments = rel.split(sep).filter((s) => s.length > 0);
    let cursor = this.realWorkspaceRoot;
    for (const seg of segments) {
      cursor = join(cursor, seg);
      if (existsSync(cursor)) {
        const stat = lstatSync(cursor);
        if (stat.isSymbolicLink()) {
          throw new WorkspaceValidationError('Symlinks não são permitidos dentro do workspace.');
        }
        const realCursor = realpathSync(cursor);
        if (
          realCursor !== this.realWorkspaceRoot &&
          !realCursor.startsWith(`${this.realWorkspaceRoot}${sep}`)
        ) {
          throw new WorkspaceValidationError('Escape de diretório via symlink bloqueado.');
        }
      }
    }
    return resolved;
  }

  private writeFileIfChanged(absPath: string, content: string): void {
    const safePath = this.assertWithinRoot(absPath);
    const parentDir = dirname(safePath);
    this.assertWithinRoot(parentDir);
    mkdirSync(parentDir, { recursive: true });

    if (existsSync(safePath)) {
      const current = readFileSync(safePath, 'utf8');
      if (current === content) {
        return;
      }
    }

    const tempPath = join(parentDir, `.tmp-${randomUUID()}`);
    writeFileSync(tempPath, content, 'utf8');
    try {
      renameSync(tempPath, safePath);
    } catch (err) {
      rmSync(tempPath, { force: true });
      throw err;
    }
  }

  private removeManagedFileAndPruneEmptyParents(relPath: string): void {
    const absPath = this.assertWithinRoot(join(this.realWorkspaceRoot, relPath));
    if (existsSync(absPath)) {
      const stat = lstatSync(absPath);
      if (stat.isFile()) {
        unlinkSync(absPath);
      }
    }

    // Remove apenas subpastas vazias criadas pelo estúdio (ex.: <proj>/layouts ou <proj>)
    let cursor = dirname(absPath);
    while (cursor !== this.realWorkspaceRoot && cursor.startsWith(`${this.realWorkspaceRoot}${sep}`)) {
      try {
        const entries = readdirSync(cursor);
        if (entries.length === 0) {
          rmSync(cursor, { recursive: false });
          cursor = dirname(cursor);
        } else {
          break;
        }
      } catch {
        break;
      }
    }
  }

  private scanDiskFiles(): {
    readonly decksByFolder: Map<string, Map<string, string>>;
    readonly projectLayouts: Map<string, Map<string, string>>;
    readonly sharedLayouts: Map<string, string>;
  } {
    const decksByFolder = new Map<string, Map<string, string>>();
    const projectLayouts = new Map<string, Map<string, string>>();
    const sharedLayouts = new Map<string, string>();

    let rootEntries;
    try {
      rootEntries = readdirSync(this.realWorkspaceRoot, { withFileTypes: true });
    } catch {
      return { decksByFolder, projectLayouts, sharedLayouts };
    }

    for (const entry of rootEntries) {
      if (entry.isSymbolicLink() || !entry.isDirectory()) {
        continue;
      }
      if (entry.name.startsWith('.')) {
        continue;
      }

      if (entry.name === SHARED_LAYOUTS_DIR) {
        const sharedDir = this.assertWithinRoot(join(this.realWorkspaceRoot, entry.name));
        for (const fileEntry of readdirSync(sharedDir, { withFileTypes: true })) {
          if (
            fileEntry.isSymbolicLink() ||
            !fileEntry.isFile() ||
            !fileEntry.name.toLowerCase().endsWith('.mdl') ||
            !isSafeSegment(fileEntry.name)
          ) {
            continue;
          }
          const full = this.assertWithinRoot(join(sharedDir, fileEntry.name));
          sharedLayouts.set(fileEntry.name, readFileSync(full, 'utf8'));
        }
        continue;
      }

      if (!isSafeSegment(entry.name)) {
        continue;
      }

      const projectDir = this.assertWithinRoot(join(this.realWorkspaceRoot, entry.name));
      const projectEntries = readdirSync(projectDir, { withFileTypes: true });
      const deckMap = new Map<string, string>();

      for (const fileEntry of projectEntries) {
        if (fileEntry.isSymbolicLink()) {
          continue;
        }
        if (
          fileEntry.isFile() &&
          fileEntry.name.toLowerCase().endsWith('.mdx') &&
          isSafeSegment(fileEntry.name)
        ) {
          const full = this.assertWithinRoot(join(projectDir, fileEntry.name));
          deckMap.set(fileEntry.name, readFileSync(full, 'utf8'));
        } else if (fileEntry.isDirectory() && fileEntry.name === 'layouts') {
          const layoutsDir = this.assertWithinRoot(join(projectDir, 'layouts'));
          const layoutMap = new Map<string, string>();
          for (const layoutEntry of readdirSync(layoutsDir, { withFileTypes: true })) {
            if (
              layoutEntry.isSymbolicLink() ||
              !layoutEntry.isFile() ||
              !layoutEntry.name.toLowerCase().endsWith('.mdl') ||
              !isSafeSegment(layoutEntry.name)
            ) {
              continue;
            }
            const full = this.assertWithinRoot(join(layoutsDir, layoutEntry.name));
            layoutMap.set(layoutEntry.name, readFileSync(full, 'utf8'));
          }
          if (layoutMap.size > 0) {
            projectLayouts.set(entry.name, layoutMap);
          }
        }
      }

      if (deckMap.size > 0) {
        decksByFolder.set(entry.name, deckMap);
      }
    }

    return { decksByFolder, projectLayouts, sharedLayouts };
  }

  public save(rawCandidate: unknown): SavedWorkspaceResult {
    const snapshot = validateWorkspaceSnapshot(rawCandidate);
    const now = new Date().toISOString();

    // 1. Mapeia destino exato de cada arquivo gerenciado (.mdx e .mdl customizados)
    const desiredFiles = new Map<string, { readonly kind: 'deck' | 'layout'; readonly content: string }>();

    for (const [deckKey, mdxContent] of Object.entries(snapshot.deckSources)) {
      const { folderName, fileName } = parseDeckKey(deckKey);
      const relPath = `${folderName}/${fileName}`;
      desiredFiles.set(relPath, { kind: 'deck', content: mdxContent });
    }

    // Descobre pasta dona de cada layout customizado
    const ownerFolderByLayout = new Map<string, string>();
    for (const folder of snapshot.layoutFolders) {
      if (folder.id === LAYOUT_LIBRARY_FOLDER_ID) {
        continue;
      }
      if (!isSafeSegment(folder.name)) {
        continue;
      }
      for (const fileName of folder.files) {
        if (!ownerFolderByLayout.has(fileName)) {
          ownerFolderByLayout.set(fileName, folder.name);
        }
      }
    }

    let customLayoutCount = 0;
    for (const [layoutName, mdlContent] of Object.entries(snapshot.layoutSources)) {
      if (isUnchangedBuiltinLayout(layoutName, mdlContent)) {
        continue;
      }
      customLayoutCount += 1;
      const ownerFolder = ownerFolderByLayout.get(layoutName);
      const relPath = ownerFolder
        ? `${ownerFolder}/layouts/${layoutName}`
        : `${SHARED_LAYOUTS_DIR}/${layoutName}`;
      desiredFiles.set(relPath, { kind: 'layout', content: mdlContent });
    }

    // 2. Consulta arquivos previamente gerenciados para remover apenas os que saíram
    const prevRows = this.db
      .prepare('SELECT rel_path FROM managed_files')
      .all() as Array<{ rel_path: string }>;
    const previousPaths = new Set(prevRows.map((row) => row.rel_path));

    // 3. Escreve arquivos novos/modificados no disco
    for (const [relPath, entry] of desiredFiles.entries()) {
      this.writeFileIfChanged(join(this.realWorkspaceRoot, relPath), entry.content);
    }

    // 4. Remove do disco apenas arquivos previamente gerenciados que foram excluídos/renomeados
    for (const oldRelPath of previousPaths) {
      if (!desiredFiles.has(oldRelPath)) {
        this.removeManagedFileAndPruneEmptyParents(oldRelPath);
      }
    }

    // 5. Persiste metadados, índice gerenciado e Lixeira no SQLite em transação ACID
    const trash = snapshot.trash ?? [];
    const renamedBuiltins = snapshot.renamedBuiltinLayouts ?? [];

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO workspace_meta (
             id, schema_version, catalog_version, locale, editor_open,
             selected_deck, selected_layout, deck_folders_json, layout_folders_json,
             renamed_builtins_json, updated_at
           ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             schema_version = excluded.schema_version,
             catalog_version = excluded.catalog_version,
             locale = excluded.locale,
             editor_open = excluded.editor_open,
             selected_deck = excluded.selected_deck,
             selected_layout = excluded.selected_layout,
             deck_folders_json = excluded.deck_folders_json,
             layout_folders_json = excluded.layout_folders_json,
             renamed_builtins_json = excluded.renamed_builtins_json,
             updated_at = excluded.updated_at`,
        )
        .run(
          snapshot.schemaVersion,
          snapshot.catalogVersion ?? 3,
          snapshot.locale,
          snapshot.editorOpen ? 1 : 0,
          snapshot.selectedDeck,
          snapshot.selectedLayout,
          JSON.stringify(snapshot.deckFolders),
          JSON.stringify(snapshot.layoutFolders),
          JSON.stringify(renamedBuiltins),
          now,
        );

      this.db.exec('DELETE FROM managed_files');
      const insertManaged = this.db.prepare(
        'INSERT INTO managed_files (rel_path, kind, updated_at) VALUES (?, ?, ?)',
      );
      for (const [relPath, entry] of desiredFiles.entries()) {
        insertManaged.run(relPath, entry.kind, now);
      }

      this.db.exec('DELETE FROM trash_items');
      const insertTrash = this.db.prepare(
        'INSERT INTO trash_items (id, kind, deleted_at, payload_json) VALUES (?, ?, ?, ?)',
      );
      for (const item of trash) {
        insertTrash.run(item.id, item.kind, item.deletedAt, JSON.stringify(item));
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      updatedAt: now,
      stats: {
        deckCount: Object.keys(snapshot.deckSources).length,
        customLayoutCount,
        trashCount: trash.length,
      },
    };
  }

  public load(): LoadedWorkspaceResult {
    const metaRow = this.db
      .prepare(
        `SELECT schema_version, catalog_version, locale, editor_open,
                selected_deck, selected_layout, deck_folders_json,
                layout_folders_json, renamed_builtins_json, updated_at
         FROM workspace_meta WHERE id = 1`,
      )
      .get() as
      | {
          schema_version: number;
          catalog_version: number | null;
          locale: string;
          editor_open: number;
          selected_deck: string;
          selected_layout: string;
          deck_folders_json: string;
          layout_folders_json: string;
          renamed_builtins_json: string;
          updated_at: string;
        }
      | undefined;

    const disk = this.scanDiskFiles();
    const hasDiskContent =
      disk.decksByFolder.size > 0 ||
      disk.projectLayouts.size > 0 ||
      disk.sharedLayouts.size > 0;

    if (!metaRow && !hasDiskContent) {
      return {
        initialized: false,
        snapshot: null,
        updatedAt: null,
        stats: { deckCount: 0, customLayoutCount: 0, trashCount: 0 },
      };
    }

    const storedDeckFolders: ExplorerFolder[] = metaRow
      ? (JSON.parse(metaRow.deck_folders_json) as ExplorerFolder[])
      : [];
    const storedLayoutFolders: ExplorerFolder[] = metaRow
      ? (JSON.parse(metaRow.layout_folders_json) as ExplorerFolder[])
      : [
          {
            id: LAYOUT_LIBRARY_FOLDER_ID,
            name: 'Layouts SimpleDecks',
            pinned: true,
            expanded: true,
            files: Object.keys(BUILTIN_LAYOUT_SOURCES),
          },
        ];
    const renamedBuiltins: string[] = metaRow
      ? (JSON.parse(metaRow.renamed_builtins_json) as string[])
      : [];
    const trashRows = this.db
      .prepare('SELECT payload_json FROM trash_items ORDER BY deleted_at DESC')
      .all() as Array<{ payload_json: string }>;
    const trash: TrashedItem[] = trashRows.map((row) => JSON.parse(row.payload_json) as TrashedItem);

    // 1. Reconcilia deckSources e deckFolders diretamente com o que existe no disco
    const deckSources: Record<string, string> = {};
    const folderOrderNames = new Set<string>();
    const reconciledDeckFolders: ExplorerFolder[] = [];

    for (const folder of storedDeckFolders) {
      folderOrderNames.add(folder.name);
      const diskFiles = disk.decksByFolder.get(folder.name);
      if (!diskFiles) {
        // Preserva pasta vazia criada explicitamente pelo usuário no estúdio
        reconciledDeckFolders.push({ ...folder, files: [] });
        continue;
      }
      const orderedFiles: string[] = [];
      for (const existingName of folder.files) {
        const content = diskFiles.get(existingName);
        if (content !== undefined) {
          orderedFiles.push(existingName);
          deckSources[`${folder.name}/${existingName}`] = content;
        }
      }
      for (const [diskName, content] of Array.from(diskFiles.entries()).sort(([a], [b]) =>
        a.localeCompare(b),
      )) {
        if (!orderedFiles.includes(diskName)) {
          orderedFiles.push(diskName);
          deckSources[`${folder.name}/${diskName}`] = content;
        }
      }
      reconciledDeckFolders.push({ ...folder, files: orderedFiles });
    }

    // Descobre novas pastas criadas externamente no disco (Git / terminal / agente IA)
    for (const [folderName, diskFiles] of Array.from(disk.decksByFolder.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (folderOrderNames.has(folderName)) {
        continue;
      }
      const files = Array.from(diskFiles.keys()).sort((a, b) => a.localeCompare(b));
      for (const fileName of files) {
        const content = diskFiles.get(fileName);
        if (content !== undefined) {
          deckSources[`${folderName}/${fileName}`] = content;
        }
      }
      reconciledDeckFolders.push({
        id: makeFolderId('proj', folderName),
        name: folderName,
        expanded: true,
        files,
      });
    }

    // 2. Reconcilia layoutSources e layoutFolders (built-ins + layouts customizados no disco)
    const renamedSet = new Set(renamedBuiltins);
    const layoutSources: Record<string, string> = {};
    for (const [name, src] of Object.entries(BUILTIN_LAYOUT_SOURCES)) {
      if (!renamedSet.has(name)) {
        layoutSources[name] = src;
      }
    }

    let customLayoutCount = 0;
    for (const [name, src] of disk.sharedLayouts.entries()) {
      layoutSources[name] = src;
      customLayoutCount += 1;
    }

    const layoutFolderByName = new Map<string, ExplorerFolder>();
    const reconciledLayoutFolders: ExplorerFolder[] = [];
    for (const folder of storedLayoutFolders) {
      if (folder.id === LAYOUT_LIBRARY_FOLDER_ID) {
        reconciledLayoutFolders.push({
          ...folder,
          files: Object.keys(BUILTIN_LAYOUT_SOURCES).filter((name) => !renamedSet.has(name)),
        });
        continue;
      }
      const diskLayouts = disk.projectLayouts.get(folder.name);
      const orderedFiles: string[] = [];
      if (diskLayouts) {
        for (const existingName of folder.files) {
          const content = diskLayouts.get(existingName);
          if (content !== undefined) {
            orderedFiles.push(existingName);
            layoutSources[existingName] = content;
            customLayoutCount += 1;
          }
        }
        for (const [diskName, content] of Array.from(diskLayouts.entries()).sort(([a], [b]) =>
          a.localeCompare(b),
        )) {
          if (!orderedFiles.includes(diskName)) {
            orderedFiles.push(diskName);
            layoutSources[diskName] = content;
            customLayoutCount += 1;
          }
        }
      }
      const entry: ExplorerFolder = { ...folder, files: orderedFiles };
      layoutFolderByName.set(folder.name, entry);
      reconciledLayoutFolders.push(entry);
    }

    for (const [projectName, diskLayouts] of Array.from(disk.projectLayouts.entries()).sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      if (layoutFolderByName.has(projectName)) {
        continue;
      }
      const files = Array.from(diskLayouts.keys()).sort((a, b) => a.localeCompare(b));
      for (const layoutName of files) {
        const content = diskLayouts.get(layoutName);
        if (content !== undefined) {
          layoutSources[layoutName] = content;
          customLayoutCount += 1;
        }
      }
      reconciledLayoutFolders.push({
        id: makeFolderId('layout-proj', projectName),
        name: projectName,
        expanded: true,
        files,
      });
    }

    const allDeckKeys = Object.keys(deckSources);
    const storedSelectedDeck = metaRow?.selected_deck ?? '';
    const selectedDeck =
      storedSelectedDeck && storedSelectedDeck in deckSources
        ? storedSelectedDeck
        : (allDeckKeys[0] ?? '');

    const storedSelectedLayout = metaRow?.selected_layout ?? 'default.mdl';
    const selectedLayout =
      storedSelectedLayout && storedSelectedLayout in layoutSources
        ? storedSelectedLayout
        : (Object.keys(layoutSources)[0] ?? 'default.mdl');

    const locale = metaRow?.locale === 'en' ? 'en' : 'pt';
    const catalogVersion =
      metaRow?.catalog_version === 1 ||
      metaRow?.catalog_version === 2 ||
      metaRow?.catalog_version === 3
        ? metaRow.catalog_version
        : 3;

    const snapshot: WorkspaceSnapshot = {
      schemaVersion: 1,
      catalogVersion,
      locale,
      editorOpen: metaRow ? metaRow.editor_open === 1 : false,
      deckFolders: reconciledDeckFolders,
      layoutFolders: reconciledLayoutFolders,
      deckSources,
      layoutSources,
      selectedDeck,
      selectedLayout,
      ...(trash.length > 0 ? { trash } : {}),
      ...(renamedBuiltins.length > 0 ? { renamedBuiltinLayouts: renamedBuiltins } : {}),
    };

    return {
      initialized: true,
      snapshot,
      updatedAt: metaRow?.updated_at ?? new Date().toISOString(),
      stats: {
        deckCount: allDeckKeys.length,
        customLayoutCount,
        trashCount: trash.length,
      },
    };
  }
}

export interface SwitchWorkspaceResult {
  readonly workspaceDir: string;
  readonly copiedFiles: number;
  readonly loaded: LoadedWorkspaceResult;
}

export interface LocalWorkspaceManagerOptions {
  readonly defaultWorkspaceDir: string;
  readonly configFilePath?: string | null;
  readonly explicitStateDbPath?: string | null;
}

function readSavedWorkspaceDir(configFilePath: string): string | null {
  if (configFilePath === ':memory:' || !existsSync(configFilePath)) {
    return null;
  }
  try {
    const raw = readFileSync(configFilePath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed['workspaceDir'] === 'string' && parsed['workspaceDir'].trim().length > 0) {
      return validateWorkspaceDirectoryPath(parsed['workspaceDir']);
    }
  } catch {
    // Config corrompida ou bloqueada -> ignora e usa default
  }
  return null;
}

function writeSavedWorkspaceDir(configFilePath: string, workspaceDir: string): void {
  if (configFilePath === ':memory:') {
    return;
  }
  const absConfig = resolve(configFilePath);
  const parent = dirname(absConfig);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  try {
    chmodSync(parent, 0o700);
  } catch {
    // Melhor esforço
  }
  const tempPath = join(parent, `.tmp-${randomUUID()}`);
  writeFileSync(
    tempPath,
    `${JSON.stringify({ workspaceDir, updatedAt: new Date().toISOString() }, null, 2)}\n`,
    { encoding: 'utf8', mode: 0o600 },
  );
  renameSync(tempPath, absConfig);
  try {
    chmodSync(absConfig, 0o600);
  } catch {
    // Melhor esforço
  }
}

/**
 * Gerencia a pasta de trabalho ativa do SimpleDecks (Modelo 3) com troca ao vivo
 * via menu `Arquivo → Definir pasta de trabalho...` sem reiniciar o servidor.
 */
export class LocalWorkspaceManager {
  private readonly configFilePath: string | null;
  private readonly explicitStateDbPath: string | null;
  private store: LocalWorkspaceStore;

  constructor(options: LocalWorkspaceManagerOptions) {
    this.configFilePath = options.configFilePath ?? null;
    this.explicitStateDbPath = options.explicitStateDbPath ?? null;
    const saved =
      this.configFilePath && this.configFilePath !== ':memory:'
        ? readSavedWorkspaceDir(this.configFilePath)
        : null;
    const activeDir = saved ?? resolve(expandUserPath(options.defaultWorkspaceDir));
    this.store = new LocalWorkspaceStore({
      workspaceDir: activeDir,
      stateDbPath: this.explicitStateDbPath,
    });
  }

  public getWorkspaceDir(): string {
    return this.store.getWorkspaceDir();
  }

  public getStateDbPath(): string {
    return this.store.getStateDbPath();
  }

  public load(): LoadedWorkspaceResult {
    return this.store.load();
  }

  public save(rawCandidate: unknown): SavedWorkspaceResult {
    return this.store.save(rawCandidate);
  }

  public switchLocation(
    rawPath: string,
    options: { readonly copyCurrent?: boolean } = {},
  ): SwitchWorkspaceResult {
    const targetDir = validateWorkspaceDirectoryPath(rawPath);
    const currentDir = this.store.getWorkspaceDir();

    if (resolve(targetDir) === resolve(currentDir)) {
      return {
        workspaceDir: currentDir,
        copiedFiles: 0,
        loaded: this.store.load(),
      };
    }

    mkdirSync(targetDir, { recursive: true, mode: 0o700 });
    const realTarget = realpathSync(targetDir);
    let copiedFiles = 0;

    if (options.copyCurrent) {
      const currentLoaded = this.store.load();
      if (currentLoaded.snapshot) {
        const snap = currentLoaded.snapshot;
        for (const [deckKey, mdxContent] of Object.entries(snap.deckSources)) {
          const { folderName, fileName } = parseDeckKey(deckKey);
          const destDir = join(realTarget, folderName);
          const destFile = join(destDir, fileName);
          if (!existsSync(destFile)) {
            mkdirSync(destDir, { recursive: true });
            writeFileSync(destFile, mdxContent, 'utf8');
            copiedFiles += 1;
          }
        }

        const ownerByLayout = new Map<string, string>();
        for (const folder of snap.layoutFolders) {
          if (folder.id === LAYOUT_LIBRARY_FOLDER_ID || !isSafeSegment(folder.name)) {
            continue;
          }
          for (const fileName of folder.files) {
            if (!ownerByLayout.has(fileName)) {
              ownerByLayout.set(fileName, folder.name);
            }
          }
        }

        for (const [layoutName, mdlContent] of Object.entries(snap.layoutSources)) {
          if (isUnchangedBuiltinLayout(layoutName, mdlContent)) {
            continue;
          }
          validateLayoutFileName(layoutName);
          const ownerFolder = ownerByLayout.get(layoutName);
          const destDir = ownerFolder
            ? join(realTarget, ownerFolder, 'layouts')
            : join(realTarget, SHARED_LAYOUTS_DIR);
          const destFile = join(destDir, layoutName);
          if (!existsSync(destFile)) {
            mkdirSync(destDir, { recursive: true });
            writeFileSync(destFile, mdlContent, 'utf8');
            copiedFiles += 1;
          }
        }
      }
    }

    this.store.close();
    this.store = new LocalWorkspaceStore({
      workspaceDir: targetDir,
      stateDbPath: this.explicitStateDbPath,
    });

    if (this.configFilePath && this.configFilePath !== ':memory:') {
      writeSavedWorkspaceDir(this.configFilePath, targetDir);
    }

    return {
      workspaceDir: this.store.getWorkspaceDir(),
      copiedFiles,
      loaded: this.store.load(),
    };
  }

  public close(): void {
    this.store.close();
  }
}
