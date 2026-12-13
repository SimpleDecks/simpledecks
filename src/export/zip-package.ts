import JSZip from 'jszip';
import { compileDeck, parseLsd, type BlockNode, type LsdLayout } from '../domain/index.js';

export interface SimpleDeckZipManifest {
  readonly schemaVersion: '1.0';
  readonly name: string;
  readonly defaultLayout: string;
  readonly exportedAt: string;
  readonly layouts: readonly string[];
  readonly assets: readonly string[];
}

export interface ExportSimpleDeckZipInput {
  readonly name: string;
  readonly deckSource: string;
  readonly layoutSources: Readonly<Record<string, string>>;
  readonly assets?: Readonly<Record<string, Uint8Array>>;
  readonly exportedAt?: string;
}

export interface ImportedSimpleDeckZip {
  readonly manifest: SimpleDeckZipManifest;
  readonly deckSource: string;
  readonly layouts: Readonly<Record<string, string>>;
  readonly assets: Readonly<Record<string, Uint8Array>>;
}

export interface UploadImportedAssetsResult {
  readonly uploaded: number;
  readonly failed: number;
  readonly pathMap: Readonly<Record<string, string>>;
}

function isSafeZipEntryPath(entryPath: string): boolean {
  if (entryPath.length === 0 || entryPath.startsWith('/') || entryPath.includes('\\')) {
    return false;
  }
  if (/[\u0000-\u001f\u007f]/.test(entryPath)) {
    return false;
  }
  const segments = entryPath.split('/');
  return !segments.some((seg) => seg === '..');
}

function extractLocalAssetName(rawSrc: string | undefined): string | null {
  if (!rawSrc) {
    return null;
  }
  const trimmed = rawSrc.trim();
  let candidate: string | null = null;
  if (trimmed.startsWith('assets/')) {
    candidate = trimmed.slice('assets/'.length);
  } else if (trimmed.startsWith('./assets/')) {
    candidate = trimmed.slice('./assets/'.length);
  } else if (trimmed.startsWith('/api/assets/')) {
    try {
      candidate = decodeURIComponent(trimmed.slice('/api/assets/'.length));
    } catch {
      return null;
    }
  }
  if (!candidate) {
    return null;
  }
  const withoutQuery = candidate.split(/[?#]/)[0] ?? '';
  if (withoutQuery.length === 0 || !isSafeZipEntryPath(withoutQuery)) {
    return null;
  }
  return withoutQuery;
}

function collectBlockAssets(nodes: readonly BlockNode[], acc: Set<string>): void {
  for (const node of nodes) {
    if (node.type === 'image') {
      const assetName = extractLocalAssetName(node.src);
      if (assetName) {
        acc.add(assetName);
      }
    } else if (node.type === 'blockquote') {
      collectBlockAssets(node.blocks, acc);
    }
  }
}

export function collectReferencedAssets(
  deckSource: string,
  layoutSources: Readonly<Record<string, string>>,
): string[] {
  const referencedLayouts = collectReferencedLayouts(deckSource, layoutSources);
  const parsedRegistry: Record<string, LsdLayout> = {};
  const assets = new Set<string>();

  for (const layoutName of referencedLayouts) {
    const parsed = parseLsd(layoutSources[layoutName] ?? '', layoutName);
    parsedRegistry[layoutName] = parsed;

    const defaultBg = extractLocalAssetName(parsed.defaultStyle.bgimage);
    if (defaultBg) {
      assets.add(defaultBg);
    }
    for (const quad of Object.values(parsed.quadrilaterals)) {
      const boxBg = extractLocalAssetName(quad.style.bgimage);
      if (boxBg) {
        assets.add(boxBg);
      }
    }
  }

  const compiled = compileDeck(deckSource, {
    layouts: parsedRegistry,
    includeBuiltins: false,
  });

  for (const slide of compiled.slides) {
    for (const blockNodes of Object.values(slide.blocks)) {
      collectBlockAssets(blockNodes, assets);
    }
  }

  return Array.from(assets).sort();
}

export async function fetchReferencedAssets(
  assetNames: readonly string[],
  loader: (assetName: string) => Promise<Uint8Array | null>,
): Promise<Record<string, Uint8Array>> {
  const result: Record<string, Uint8Array> = {};
  for (const assetName of assetNames) {
    if (!isSafeZipEntryPath(assetName)) {
      continue;
    }
    try {
      const bytes = await loader(assetName);
      if (bytes && bytes.byteLength > 0) {
        result[assetName] = bytes;
      }
    } catch {
      // Segue exportando mesmo se uma imagem específica não estiver acessível
    }
  }
  return result;
}

export async function uploadImportedAssets(
  assets: Readonly<Record<string, Uint8Array>>,
  uploader: (assetName: string, bytes: Uint8Array) => Promise<string | null>,
): Promise<UploadImportedAssetsResult> {
  let uploaded = 0;
  let failed = 0;
  const pathMap: Record<string, string> = {};

  for (const [assetName, bytes] of Object.entries(assets)) {
    if (!isSafeZipEntryPath(assetName) || bytes.byteLength === 0) {
      failed += 1;
      continue;
    }
    try {
      const storedPath = await uploader(assetName, bytes);
      if (storedPath) {
        uploaded += 1;
        const originalRef = `assets/${assetName}`;
        if (storedPath !== originalRef) {
          pathMap[originalRef] = storedPath;
        }
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return { uploaded, failed, pathMap };
}

export function rewriteAssetReferences(
  source: string,
  pathMap: Readonly<Record<string, string>>,
): string {
  const entries = Object.entries(pathMap).sort((a, b) => b[0].length - a[0].length);
  if (entries.length === 0) {
    return source;
  }
  let updated = source;
  for (const [oldRef, newRef] of entries) {
    updated = updated.split(`./${oldRef}`).join(newRef);
    updated = updated.split(oldRef).join(newRef);
  }
  return updated;
}

function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

export function collectReferencedLayouts(
  deckSource: string,
  layoutSources: Readonly<Record<string, string>>,
): string[] {
  const parsedRegistry: Record<string, LsdLayout> = {};
  for (const [name, src] of Object.entries(layoutSources)) {
    parsedRegistry[name] = parseLsd(src, name);
  }
  const compiled = compileDeck(deckSource, {
    layouts: parsedRegistry,
    includeBuiltins: false,
  });

  const referenced = new Set<string>();
  referenced.add(compiled.meta.defaultLayout);
  for (const slide of compiled.slides) {
    referenced.add(slide.layoutRef);
  }

  return Array.from(referenced)
    .filter((layoutName) => layoutName in layoutSources)
    .sort();
}

export async function exportSimpleDeckZip(
  input: ExportSimpleDeckZipInput,
): Promise<Uint8Array> {
  const zip = new JSZip();
  const referencedLayouts = collectReferencedLayouts(input.deckSource, input.layoutSources);

  const parsedRegistry: Record<string, LsdLayout> = {};
  for (const layoutName of referencedLayouts) {
    parsedRegistry[layoutName] = parseLsd(input.layoutSources[layoutName] ?? '', layoutName);
  }
  const compiled = compileDeck(input.deckSource, {
    layouts: parsedRegistry,
    includeBuiltins: false,
  });

  const assetNames = Object.keys(input.assets ?? {}).sort();
  for (const assetName of assetNames) {
    if (!isSafeZipEntryPath(assetName)) {
      throw new Error(`Nome de asset inválido para pacote .simpledeck.zip: "${assetName}".`);
    }
  }

  const manifest: SimpleDeckZipManifest = {
    schemaVersion: '1.0',
    name: input.name,
    defaultLayout: compiled.meta.defaultLayout,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    layouts: referencedLayouts,
    assets: assetNames,
  };

  zip.file('manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
  zip.file('deck.mdx', input.deckSource);

  for (const layoutName of referencedLayouts) {
    if (!isSafeZipEntryPath(layoutName)) {
      throw new Error(`Nome de layout inválido para pacote .simpledeck.zip: "${layoutName}".`);
    }
    zip.file(`layouts/${layoutName}`, input.layoutSources[layoutName] ?? '');
  }

  if (input.assets) {
    for (const assetName of assetNames) {
      const data = input.assets[assetName];
      if (data) {
        zip.file(`assets/${assetName}`, data);
      }
    }
  }

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function importSimpleDeckZip(bytes: Uint8Array): Promise<ImportedSimpleDeckZip> {
  if (!hasZipSignature(bytes)) {
    throw new Error('Arquivo inválido: assinatura ZIP (PK) ausente.');
  }

  const zip = await JSZip.loadAsync(bytes);

  for (const entryPath of Object.keys(zip.files)) {
    if (!isSafeZipEntryPath(entryPath)) {
      throw new Error(`Entrada insegura detectada no pacote ZIP: "${entryPath}".`);
    }
  }

  const deckFile = zip.file('deck.mdx');
  if (!deckFile) {
    throw new Error('Pacote .simpledeck.zip inválido: arquivo deck.mdx ausente.');
  }
  const deckSource = await deckFile.async('string');

  const layouts: Record<string, string> = {};
  const assets: Record<string, Uint8Array> = {};

  for (const [entryPath, entry] of Object.entries(zip.files)) {
    if (entry.dir) {
      continue;
    }
    if (entryPath.startsWith('layouts/') && entryPath.toLowerCase().endsWith('.mdl')) {
      const layoutName = entryPath.slice('layouts/'.length);
      if (layoutName.length > 0 && !layoutName.includes('/')) {
        layouts[layoutName] = await entry.async('string');
      }
    } else if (entryPath.startsWith('assets/')) {
      const assetName = entryPath.slice('assets/'.length);
      if (assetName.length > 0) {
        assets[assetName] = await entry.async('uint8array');
      }
    }
  }

  let manifest: SimpleDeckZipManifest;
  const manifestFile = zip.file('manifest.json');
  if (manifestFile) {
    const parsed: unknown = JSON.parse(await manifestFile.async('string'));
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      (parsed as Record<string, unknown>)['schemaVersion'] !== '1.0'
    ) {
      throw new Error('manifest.json inválido ou versão de schema não suportada.');
    }
    const obj = parsed as Record<string, unknown>;
    manifest = {
      schemaVersion: '1.0',
      name: typeof obj['name'] === 'string' ? obj['name'] : 'apresentacao-importada',
      defaultLayout:
        typeof obj['defaultLayout'] === 'string' ? obj['defaultLayout'] : 'default.mdl',
      exportedAt: typeof obj['exportedAt'] === 'string' ? obj['exportedAt'] : '',
      layouts: Object.keys(layouts).sort(),
      assets: Object.keys(assets).sort(),
    };
  } else {
    const compiled = compileDeck(deckSource);
    manifest = {
      schemaVersion: '1.0',
      name: compiled.meta.title,
      defaultLayout: compiled.meta.defaultLayout,
      exportedAt: '',
      layouts: Object.keys(layouts).sort(),
      assets: Object.keys(assets).sort(),
    };
  }

  return {
    manifest,
    deckSource,
    layouts,
    assets,
  };
}
