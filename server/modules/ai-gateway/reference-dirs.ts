import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';

export interface ReferenceDirEntry {
  readonly id: string;
  readonly alias: string;
  readonly rootPath: string;
  readonly addedAt: string;
}

export interface ReferenceFileEntry {
  readonly dir: string;
  readonly relativePath: string;
  readonly sizeBytes: number;
}

export type AddReferenceDirResult =
  | { readonly ok: true; readonly entry: ReferenceDirEntry; readonly dirs: readonly ReferenceDirEntry[] }
  | { readonly ok: false; readonly reason: string };

export type ReadReferenceFileResult =
  | {
      readonly ok: true;
      readonly dir: string;
      readonly relativePath: string;
      readonly totalChars: number;
      readonly offset: number;
      readonly truncated: boolean;
      readonly nextOffset: number | null;
      readonly content: string;
    }
  | { readonly ok: false; readonly reason: string };

const MAX_REFERENCE_DIRS = 12;
const MAX_LIST_FILES = 200;
const MAX_SCAN_DEPTH = 6;
const MAX_FILE_BYTES = 512 * 1024;
const DEFAULT_READ_CHARS = 20_000;
const MAX_READ_CHARS = 24_000;

const BLOCKED_DIR_NAMES = new Set<string>([
  '.git',
  '.svn',
  '.hg',
  '.ssh',
  '.gnupg',
  '.aws',
  '.kube',
  '.obsidian',
  '.stversions',
  '.local-data',
  '.venv',
  'venv',
  'node_modules',
  'dist',
  'dist-server',
  'build',
  '__pycache__',
  '.mypy_cache',
  '.pytest_cache',
  '.ruff_cache',
]);

const ALLOWED_TEXT_EXTENSIONS = new Set<string>([
  '.md',
  '.mdx',
  '.mdl',
  '.txt',
  '.rst',
  '.adoc',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.css',
  '.html',
  '.htm',
  '.sql',
  '.sh',
  '.csv',
  '.xml',
]);

const ALLOWED_EXTENSIONLESS_NAMES = new Set<string>([
  'readme',
  'license',
  'changelog',
  'makefile',
  'dockerfile',
]);

const SENSITIVE_FILE_PATTERNS: readonly RegExp[] = [
  /^\.env(\..+)?$/i,
  /\.(pem|key|p12|pfx|jks|kdbx|keystore|crt|cer|der|asc|gpg|sqlite|sqlite3|db)$/i,
  /^id_(rsa|ed25519|ecdsa|dsa)(\.pub)?$/i,
  /(secret|credential|password|passwd|private[_-]?key|api[_-]?key|token|shadow|htpasswd)/i,
];

function isSubPath(rootReal: string, candidateReal: string): boolean {
  if (candidateReal === rootReal) {
    return true;
  }
  const rel = relative(rootReal, candidateReal);
  return rel.length > 0 && !rel.startsWith('..') && !isAbsolute(rel);
}

function getBlockedSystemRoots(): string[] {
  const home = homedir();
  const roots = [
    '/etc',
    '/proc',
    '/sys',
    '/dev',
    '/root',
    resolve(home, '.ssh'),
    resolve(home, '.gnupg'),
    resolve(home, '.aws'),
    resolve(home, '.config', 'gcloud'),
    resolve(home, '.config', 'karu'),
  ];
  const resolved: string[] = [];
  for (const r of roots) {
    try {
      resolved.push(existsSync(r) ? realpathSync(r) : resolve(r));
    } catch {
      resolved.push(resolve(r));
    }
  }
  return resolved;
}

export function isSensitiveReferenceFileName(fileName: string): boolean {
  const clean = fileName.trim();
  if (clean.length === 0) {
    return true;
  }
  return SENSITIVE_FILE_PATTERNS.some((pattern) => pattern.test(clean));
}

export function isAllowedReferenceFileName(fileName: string): boolean {
  if (isSensitiveReferenceFileName(fileName)) {
    return false;
  }
  const lower = fileName.toLowerCase();
  if (ALLOWED_EXTENSIONLESS_NAMES.has(lower)) {
    return true;
  }
  const ext = extname(lower);
  return ALLOWED_TEXT_EXTENSIONS.has(ext);
}

export function expandUserPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/^["']|["']$/g, '');
  if (trimmed === '~') {
    return homedir();
  }
  if (trimmed.startsWith('~/') || trimmed.startsWith(`~${sep}`)) {
    return resolve(homedir(), trimmed.slice(2));
  }
  return resolve(trimmed);
}

export interface ReferenceDirectoryManagerOptions {
  readonly storagePath?: string;
  readonly extraBlockedRoots?: readonly string[];
}

interface PersistedReferenceDirsPayload {
  readonly schemaVersion: 1;
  readonly dirs: readonly ReferenceDirEntry[];
}

export class ReferenceDirectoryManager {
  private readonly dirs: ReferenceDirEntry[] = [];
  private readonly blockedRoots: readonly string[];
  private readonly storagePath: string | null;

  constructor(optionsOrBlockedRoots: ReferenceDirectoryManagerOptions | readonly string[] = {}) {
    const options: ReferenceDirectoryManagerOptions = Array.isArray(optionsOrBlockedRoots)
      ? { extraBlockedRoots: optionsOrBlockedRoots as readonly string[] }
      : (optionsOrBlockedRoots as ReferenceDirectoryManagerOptions);
    const extraBlocked = options.extraBlockedRoots ?? [];
    this.blockedRoots = [...getBlockedSystemRoots(), ...extraBlocked.map((p) => resolve(p))];
    const rawStorage = options.storagePath?.trim() ?? '';
    this.storagePath =
      rawStorage.length > 0 && rawStorage !== ':memory:' ? resolve(rawStorage) : null;
    this.loadFromDisk();
  }

  private validateRealRoot(rawPath: string): { ok: true; realRoot: string } | { ok: false; reason: string } {
    const trimmed = rawPath.trim();
    if (trimmed.length === 0) {
      return { ok: false, reason: 'Informe o caminho da pasta (ex.: /add-dir ~/projetos/meu-repo).' };
    }

    const expanded = expandUserPath(trimmed);
    if (!existsSync(expanded)) {
      return { ok: false, reason: `Pasta não encontrada: "${trimmed}".` };
    }

    let realRoot: string;
    try {
      realRoot = realpathSync(expanded);
    } catch {
      return { ok: false, reason: `Não foi possível acessar a pasta "${trimmed}".` };
    }

    let stats;
    try {
      stats = statSync(realRoot);
    } catch {
      return { ok: false, reason: `Não foi possível inspecionar "${trimmed}".` };
    }
    if (!stats.isDirectory()) {
      return { ok: false, reason: `"${trimmed}" não é uma pasta.` };
    }

    for (const blocked of this.blockedRoots) {
      if (isSubPath(blocked, realRoot)) {
        return {
          ok: false,
          reason: `Pasta bloqueada por política de segurança (credenciais/sistema): "${trimmed}".`,
        };
      }
    }

    return { ok: true, realRoot };
  }

  private allocateAlias(preferredBase: string): string {
    const baseAlias = preferredBase.replace(/[^a-zA-Z0-9._-]/g, '-') || 'pasta';
    let alias = baseAlias;
    let suffix = 2;
    while (this.dirs.some((d) => d.alias.toLowerCase() === alias.toLowerCase())) {
      alias = `${baseAlias}-${suffix}`;
      suffix += 1;
    }
    return alias;
  }

  private loadFromDisk(): void {
    if (!this.storagePath || !existsSync(this.storagePath)) {
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(this.storagePath, 'utf8'));
    } catch {
      return;
    }
    if (typeof parsed !== 'object' || parsed === null) {
      return;
    }
    const rawDirs = (parsed as Record<string, unknown>)['dirs'];
    if (!Array.isArray(rawDirs)) {
      return;
    }

    let droppedAny = false;
    for (const item of rawDirs) {
      if (this.dirs.length >= MAX_REFERENCE_DIRS) {
        droppedAny = true;
        break;
      }
      if (typeof item !== 'object' || item === null) {
        droppedAny = true;
        continue;
      }
      const obj = item as Record<string, unknown>;
      const rawRoot = typeof obj['rootPath'] === 'string' ? obj['rootPath'] : '';
      const validated = this.validateRealRoot(rawRoot);
      if (!validated.ok) {
        droppedAny = true;
        continue;
      }
      if (this.dirs.some((d) => d.rootPath === validated.realRoot)) {
        droppedAny = true;
        continue;
      }
      const id =
        typeof obj['id'] === 'string' && obj['id'].trim().length > 0
          ? obj['id'].trim()
          : randomUUID();
      const rawAlias =
        typeof obj['alias'] === 'string' && obj['alias'].trim().length > 0
          ? obj['alias'].trim()
          : basename(validated.realRoot);
      const alias = this.allocateAlias(rawAlias);
      const addedAt =
        typeof obj['addedAt'] === 'string' && obj['addedAt'].trim().length > 0
          ? obj['addedAt'].trim()
          : new Date().toISOString();

      this.dirs.push({
        id,
        alias,
        rootPath: validated.realRoot,
        addedAt,
      });
    }

    if (droppedAny) {
      this.persistToDisk();
    }
  }

  private persistToDisk(): void {
    if (!this.storagePath) {
      return;
    }
    const parentDir = dirname(this.storagePath);
    if (!existsSync(parentDir)) {
      mkdirSync(parentDir, { recursive: true, mode: 0o700 });
    }
    try {
      chmodSync(parentDir, 0o700);
    } catch {
      // ignora em filesystems sem suporte a chmod
    }
    const payload: PersistedReferenceDirsPayload = {
      schemaVersion: 1,
      dirs: this.dirs,
    };
    const tmpPath = `${this.storagePath}.tmp.${process.pid}.${Date.now()}`;
    writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    renameSync(tmpPath, this.storagePath);
    try {
      chmodSync(this.storagePath, 0o600);
    } catch {
      // ignora em filesystems sem suporte a chmod
    }
  }

  public listDirs(): readonly ReferenceDirEntry[] {
    return [...this.dirs];
  }

  public addDir(rawPath: string): AddReferenceDirResult {
    const validated = this.validateRealRoot(rawPath);
    if (!validated.ok) {
      return validated;
    }
    const realRoot = validated.realRoot;

    const existing = this.dirs.find((d) => d.rootPath === realRoot);
    if (existing) {
      return { ok: true, entry: existing, dirs: this.listDirs() };
    }

    if (this.dirs.length >= MAX_REFERENCE_DIRS) {
      return {
        ok: false,
        reason: `Limite máximo de ${MAX_REFERENCE_DIRS} pastas de referência simultâneas atingido. Remova uma pasta antes de adicionar outra.`,
      };
    }

    const entry: ReferenceDirEntry = {
      id: randomUUID(),
      alias: this.allocateAlias(basename(realRoot)),
      rootPath: realRoot,
      addedAt: new Date().toISOString(),
    };
    this.dirs.push(entry);
    this.persistToDisk();
    return { ok: true, entry, dirs: this.listDirs() };
  }

  public removeDir(idOrAlias: string): boolean {
    const clean = idOrAlias.trim().toLowerCase();
    const idx = this.dirs.findIndex(
      (d) =>
        d.id.toLowerCase() === clean ||
        d.alias.toLowerCase() === clean ||
        d.rootPath.toLowerCase() === clean,
    );
    if (idx < 0) {
      return false;
    }
    this.dirs.splice(idx, 1);
    this.persistToDisk();
    return true;
  }

  private findDir(dirSelector?: string): ReferenceDirEntry | null {
    if (!dirSelector || dirSelector.trim().length === 0) {
      return this.dirs[0] ?? null;
    }
    const clean = dirSelector.trim().toLowerCase();
    return (
      this.dirs.find(
        (d) =>
          d.alias.toLowerCase() === clean ||
          d.id.toLowerCase() === clean ||
          d.rootPath.toLowerCase() === clean,
      ) ?? null
    );
  }

  public listFiles(options: { readonly dir?: string; readonly query?: string } = {}): {
    readonly dirs: readonly ReferenceDirEntry[];
    readonly files: readonly ReferenceFileEntry[];
    readonly truncated: boolean;
  } {
    const targets = options.dir ? [this.findDir(options.dir)].filter((d): d is ReferenceDirEntry => d !== null) : this.dirs;
    const queryLower = options.query?.trim().toLowerCase() ?? '';
    const files: ReferenceFileEntry[] = [];
    let truncated = false;

    const walk = (entry: ReferenceDirEntry, currentDir: string, depth: number): void => {
      if (depth > MAX_SCAN_DEPTH || files.length >= MAX_LIST_FILES) {
        if (files.length >= MAX_LIST_FILES) {
          truncated = true;
        }
        return;
      }

      let dirItems;
      try {
        dirItems = readdirSync(currentDir, { withFileTypes: true });
      } catch {
        return;
      }

      dirItems.sort((a, b) => a.name.localeCompare(b.name));

      for (const item of dirItems) {
        if (files.length >= MAX_LIST_FILES) {
          truncated = true;
          return;
        }
        const name = item.name;
        if (name.startsWith('.') && name !== '.md') {
          continue;
        }
        if (item.isDirectory()) {
          if (BLOCKED_DIR_NAMES.has(name.toLowerCase())) {
            continue;
          }
          const subPath = resolve(currentDir, name);
          try {
            const subReal = realpathSync(subPath);
            if (!isSubPath(entry.rootPath, subReal)) {
              continue;
            }
            if (this.blockedRoots.some((b) => isSubPath(b, subReal))) {
              continue;
            }
            walk(entry, subReal, depth + 1);
          } catch {
            continue;
          }
          continue;
        }

        if (!isAllowedReferenceFileName(name)) {
          continue;
        }

        const fullPath = resolve(currentDir, name);
        try {
          const fileReal = realpathSync(fullPath);
          if (!isSubPath(entry.rootPath, fileReal)) {
            continue;
          }
          const st = statSync(fileReal);
          if (!st.isFile() || st.size > MAX_FILE_BYTES) {
            continue;
          }
          const relPath = relative(entry.rootPath, fileReal).split(sep).join('/');
          if (queryLower.length > 0 && !relPath.toLowerCase().includes(queryLower)) {
            continue;
          }
          files.push({
            dir: entry.alias,
            relativePath: relPath,
            sizeBytes: st.size,
          });
        } catch {
          continue;
        }
      }
    };

    for (const target of targets) {
      walk(target, target.rootPath, 0);
    }

    return {
      dirs: this.listDirs(),
      files,
      truncated,
    };
  }

  public readFile(
    dirSelector: string,
    relativePath: string,
    options: { readonly offset?: number; readonly maxChars?: number } = {},
  ): ReadReferenceFileResult {
    const entry = this.findDir(dirSelector);
    if (!entry) {
      return {
        ok: false,
        reason: `Pasta de referência "${dirSelector}" não está conectada. Use /add-dir <pasta> primeiro.`,
      };
    }

    const cleanRel = relativePath.trim().replace(/^\/+/, '');
    if (cleanRel.length === 0 || cleanRel.includes('..') || cleanRel.includes('\0')) {
      return { ok: false, reason: 'Caminho relativo inválido.' };
    }

    const segments = cleanRel.split(/[\\/]+/);
    if (segments.some((seg) => BLOCKED_DIR_NAMES.has(seg.toLowerCase()) || seg.startsWith('.'))) {
      return { ok: false, reason: 'Acesso negado a pasta ou arquivo oculto/restrito.' };
    }
    const fileName = segments[segments.length - 1] ?? '';
    if (!isAllowedReferenceFileName(fileName)) {
      return {
        ok: false,
        reason: `Arquivo bloqueado ou formato não suportado para leitura segura: "${fileName}".`,
      };
    }

    const candidatePath = resolve(entry.rootPath, cleanRel);
    if (!existsSync(candidatePath)) {
      return { ok: false, reason: `Arquivo não encontrado em "${entry.alias}": "${cleanRel}".` };
    }

    let realFile: string;
    try {
      realFile = realpathSync(candidatePath);
    } catch {
      return { ok: false, reason: `Não foi possível acessar "${cleanRel}".` };
    }

    if (!isSubPath(entry.rootPath, realFile)) {
      return { ok: false, reason: 'Acesso negado: symlink ou caminho escapa da pasta autorizada.' };
    }
    if (this.blockedRoots.some((b) => isSubPath(b, realFile))) {
      return { ok: false, reason: 'Acesso negado por política de segurança.' };
    }

    let st;
    try {
      st = statSync(realFile);
    } catch {
      return { ok: false, reason: `Não foi possível ler metadados de "${cleanRel}".` };
    }
    if (!st.isFile()) {
      return { ok: false, reason: `"${cleanRel}" não é um arquivo.` };
    }
    if (st.size > MAX_FILE_BYTES) {
      return {
        ok: false,
        reason: `Arquivo excede o limite de leitura segura (${Math.round(MAX_FILE_BYTES / 1024)} KB).`,
      };
    }

    const rawBuffer = readFileSync(realFile);
    // Rejeita binários contendo byte NUL
    if (rawBuffer.subarray(0, 4096).includes(0)) {
      return { ok: false, reason: 'Arquivo binário não suportado para leitura textual.' };
    }

    const fullText = rawBuffer.toString('utf8');
    const offset = Math.max(0, Math.floor(options.offset ?? 0));
    const maxChars = Math.max(500, Math.min(MAX_READ_CHARS, Math.floor(options.maxChars ?? DEFAULT_READ_CHARS)));
    const slice = fullText.slice(offset, offset + maxChars);
    const truncated = offset + slice.length < fullText.length;

    return {
      ok: true,
      dir: entry.alias,
      relativePath: relative(entry.rootPath, realFile).split(sep).join('/'),
      totalChars: fullText.length,
      offset,
      truncated,
      nextOffset: truncated ? offset + slice.length : null,
      content: slice,
    };
  }
}
