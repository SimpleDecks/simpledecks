import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { extname, join, resolve } from 'node:path';
import {
  MAX_ASSET_BYTES,
  validateAssetMagicBytes,
  type AllowedAssetMime,
} from './magic-bytes.js';

export interface StoredAssetMeta {
  readonly fileName: string;
  readonly assetPath: string;
  readonly publicUrl: string;
  readonly mime: AllowedAssetMime;
  readonly sizeBytes: number;
}

export interface StoredAssetFile extends StoredAssetMeta {
  readonly bytes: Uint8Array;
}

export type SaveAssetResult =
  | { readonly ok: true; readonly asset: StoredAssetMeta }
  | { readonly ok: false; readonly reason: string };

export interface AssetStore {
  save(rawFileName: string, bytes: Uint8Array): SaveAssetResult;
  read(fileName: string): StoredAssetFile | null;
  list(): readonly StoredAssetMeta[];
}

const SAFE_FILE_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,119}$/;

export function sanitizeAssetFileName(rawName: string, expectedExt: string): string {
  const base = rawName.trim().split(/[/\\]/).pop() ?? 'imagem';
  const withoutExt = base.replace(/\.[^.]+$/, '');
  const slug = withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const stem = slug.length > 0 ? slug : 'imagem';
  const ext = expectedExt.startsWith('.') ? expectedExt.toLowerCase() : `.${expectedExt.toLowerCase()}`;
  return `${stem}${ext}`;
}

export function isValidAssetFileName(fileName: string): boolean {
  return (
    SAFE_FILE_NAME_PATTERN.test(fileName) &&
    !fileName.includes('..') &&
    !fileName.includes('/') &&
    !fileName.includes('\\')
  );
}

function mimeFromExtension(ext: string): AllowedAssetMime | null {
  switch (ext.toLowerCase()) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.svg':
      return 'image/svg+xml';
    default:
      return null;
  }
}

export class MemoryAssetStore implements AssetStore {
  private readonly files = new Map<string, StoredAssetFile>();

  public save(rawFileName: string, bytes: Uint8Array): SaveAssetResult {
    const validation = validateAssetMagicBytes(bytes, MAX_ASSET_BYTES);
    if (!validation.ok) {
      return { ok: false, reason: validation.reason };
    }
    const fileName = sanitizeAssetFileName(rawFileName, validation.extension);
    const meta: StoredAssetMeta = {
      fileName,
      assetPath: `assets/${fileName}`,
      publicUrl: `/api/assets/${encodeURIComponent(fileName)}`,
      mime: validation.mime,
      sizeBytes: bytes.byteLength,
    };
    this.files.set(fileName, { ...meta, bytes: new Uint8Array(bytes) });
    return { ok: true, asset: meta };
  }

  public read(fileName: string): StoredAssetFile | null {
    if (!isValidAssetFileName(fileName)) {
      return null;
    }
    return this.files.get(fileName) ?? null;
  }

  public list(): readonly StoredAssetMeta[] {
    return [...this.files.values()]
      .map(({ fileName, assetPath, publicUrl, mime, sizeBytes }) => ({
        fileName,
        assetPath,
        publicUrl,
        mime,
        sizeBytes,
      }))
      .sort((a, b) => a.fileName.localeCompare(b.fileName));
  }
}

export class LocalAssetStore implements AssetStore {
  private readonly dirPath: string;

  constructor(dirPath: string) {
    this.dirPath = resolve(dirPath);
    if (!existsSync(this.dirPath)) {
      mkdirSync(this.dirPath, { recursive: true, mode: 0o700 });
    }
    try {
      chmodSync(this.dirPath, 0o700);
    } catch {
      // ignora em filesystems sem suporte a chmod
    }
  }

  public save(rawFileName: string, bytes: Uint8Array): SaveAssetResult {
    const validation = validateAssetMagicBytes(bytes, MAX_ASSET_BYTES);
    if (!validation.ok) {
      return { ok: false, reason: validation.reason };
    }
    const fileName = sanitizeAssetFileName(rawFileName, validation.extension);
    const fullPath = join(this.dirPath, fileName);
    writeFileSync(fullPath, bytes, { mode: 0o600 });
    try {
      chmodSync(fullPath, 0o600);
    } catch {
      // ignora
    }
    return {
      ok: true,
      asset: {
        fileName,
        assetPath: `assets/${fileName}`,
        publicUrl: `/api/assets/${encodeURIComponent(fileName)}`,
        mime: validation.mime,
        sizeBytes: bytes.byteLength,
      },
    };
  }

  public read(fileName: string): StoredAssetFile | null {
    if (!isValidAssetFileName(fileName)) {
      return null;
    }
    const fullPath = join(this.dirPath, fileName);
    if (!existsSync(fullPath)) {
      return null;
    }
    const bytes = new Uint8Array(readFileSync(fullPath));
    const validation = validateAssetMagicBytes(bytes, MAX_ASSET_BYTES);
    if (!validation.ok) {
      return null;
    }
    return {
      fileName,
      assetPath: `assets/${fileName}`,
      publicUrl: `/api/assets/${encodeURIComponent(fileName)}`,
      mime: validation.mime,
      sizeBytes: bytes.byteLength,
      bytes,
    };
  }

  public list(): readonly StoredAssetMeta[] {
    if (!existsSync(this.dirPath)) {
      return [];
    }
    const results: StoredAssetMeta[] = [];
    for (const entry of readdirSync(this.dirPath)) {
      if (!isValidAssetFileName(entry)) {
        continue;
      }
      const mime = mimeFromExtension(extname(entry));
      if (!mime) {
        continue;
      }
      const fullPath = join(this.dirPath, entry);
      try {
        const st = statSync(fullPath);
        if (!st.isFile()) {
          continue;
        }
        results.push({
          fileName: entry,
          assetPath: `assets/${entry}`,
          publicUrl: `/api/assets/${encodeURIComponent(entry)}`,
          mime,
          sizeBytes: st.size,
        });
      } catch {
        // ignora arquivos inacessíveis
      }
    }
    return results.sort((a, b) => a.fileName.localeCompare(b.fileName));
  }
}

export function createAssetStore(assetsDir: string): AssetStore {
  if (assetsDir === ':memory:') {
    return new MemoryAssetStore();
  }
  return new LocalAssetStore(assetsDir);
}
