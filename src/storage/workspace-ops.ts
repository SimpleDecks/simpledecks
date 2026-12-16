import { matchingLayoutCard } from '../domain/layout-catalog.js';
import { BUILTIN_LAYOUT_SOURCES, parseLsd, setDeckPaletteInMdx } from '../domain/index.js';
import type { Locale } from '../i18n/messages.js';
import { DEMO_DECK_SOURCES } from '../ui/demo-content.js';

export const LAYOUT_LIBRARY_FOLDER_ID = 'layouts-simpledeck';
export const LAYOUT_LIBRARY_FOLDER_NAME = 'Layouts SimpleDecks';
export const DEFAULT_CUSTOM_LAYOUTS_FOLDER_NAME = 'personalizados';

export type NewFolderLayoutScheme = 'default' | 'own' | 'clone-folder';

export interface ScopedLayoutsForDeck {
  readonly projectFolderName: string | null;
  readonly defaultLayouts: readonly string[];
  readonly projectLayouts: readonly string[];
  readonly allAllowed: readonly string[];
}

export interface ExplorerFolder {
  readonly id: string;
  readonly name: string;
  readonly pinned?: boolean;
  readonly expanded: boolean;
  readonly files: readonly string[];
}

export interface TrashedDeckItem {
  readonly id: string;
  readonly kind: 'deck';
  readonly deletedAt: string;
  readonly folderId: string;
  readonly folderName: string;
  readonly fileName: string;
  readonly deckKey: string;
  readonly mdxContent: string;
}

export interface TrashedFolderItem {
  readonly id: string;
  readonly kind: 'folder';
  readonly deletedAt: string;
  readonly folder: ExplorerFolder;
  readonly decks: Readonly<Record<string, string>>;
}

export interface TrashedLayoutItem {
  readonly id: string;
  readonly kind: 'layout';
  readonly deletedAt: string;
  readonly folderId?: string;
  readonly folderName?: string;
  readonly layoutName: string;
  readonly mdlContent: string;
}

export interface TrashedLayoutFolderItem {
  readonly id: string;
  readonly kind: 'layout-folder';
  readonly deletedAt: string;
  readonly folder: ExplorerFolder;
  readonly layouts: Readonly<Record<string, string>>;
}

export type TrashedItem =
  | TrashedDeckItem
  | TrashedFolderItem
  | TrashedLayoutItem
  | TrashedLayoutFolderItem;

export interface WorkspaceSnapshot {
  readonly schemaVersion: 1;
  readonly catalogVersion?: 1 | 2 | 3;
  readonly locale: Locale;
  readonly editorOpen: boolean;
  readonly deckFolders: readonly ExplorerFolder[];
  readonly layoutFolders: readonly ExplorerFolder[];
  readonly deckSources: Readonly<Record<string, string>>;
  readonly layoutSources: Readonly<Record<string, string>>;
  readonly selectedDeck: string;
  readonly selectedLayout: string;
  readonly trash?: readonly TrashedItem[];
  readonly renamedBuiltinLayouts?: readonly string[];
}

export function slugifySegment(raw: string, fallback: string): string {
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized.length > 0 ? normalized : fallback;
}

export function ensureExtension(name: string, ext: '.mdx' | '.mdl'): string {
  const cleaned = slugifySegment(name.replace(new RegExp(`\\${ext}$`, 'i'), ''), 'novo');
  return `${cleaned}${ext}`;
}

export function createDeckTemplate(
  title: string,
  defaultLayout: string,
  source = BUILTIN_LAYOUT_SOURCES[defaultLayout],
): string {
  const cleanTitle = title.trim().length > 0 ? title.trim() : 'Nova Apresentação';
  const header = `---
title: ${cleanTitle}
author: usuario-demo
default_layout: ${defaultLayout}
aspect_ratio: 16:9
theme: dark
---
`;

  const card = matchingLayoutCard(defaultLayout, source);
  if (card) {
    return header + '\n' + card.example.replace('{title}', () => cleanTitle) + '\n';
  }

  const blocks = source ? Object.keys(parseLsd(source, defaultLayout).quadrilaterals) : [];
  const first = blocks.includes('t') ? 't' : blocks[0];
  return header + '\n' + (first ? ':: ' + first + '\n' : '') + '# ' + cleanTitle + '\n';
}

export function setDeckDefaultLayout(mdxSource: string, newLayoutName: string): string {
  const normalized = mdxSource.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  if (lines.length >= 3 && (lines[0] ?? '').trim() === '---') {
    let closingIndex = -1;
    for (let i = 1; i < lines.length; i += 1) {
      if ((lines[i] ?? '').trim() === '---') {
        closingIndex = i;
        break;
      }
    }

    if (closingIndex > 0) {
      const frontmatterLines = lines.slice(1, closingIndex);
      let replaced = false;
      const updatedFrontmatter = frontmatterLines.map((line) => {
        if (/^\s*default_layout\s*:/i.test(line)) {
          replaced = true;
          return `default_layout: ${newLayoutName}`;
        }
        return line;
      });

      if (!replaced) {
        updatedFrontmatter.push(`default_layout: ${newLayoutName}`);
      }

      return ['---', ...updatedFrontmatter, '---', ...lines.slice(closingIndex + 1)].join('\n');
    }
  }

  const trimmedStart = normalized.replace(/^\n+/, '');
  return `---\ndefault_layout: ${newLayoutName}\n---\n\n${trimmedStart}`;
}

export function createDefaultWorkspaceSnapshot(): WorkspaceSnapshot {
  const builtinNames = Object.keys(BUILTIN_LAYOUT_SOURCES);
  return {
    schemaVersion: 1,
    catalogVersion: 3,
    locale: 'pt',
    editorOpen: false,
    deckFolders: [
      {
        id: 'proj-demo',
        name: 'apresentacao-exemplo',
        pinned: true,
        expanded: true,
        files: ['visao-geral.mdx', 'arquitetura-sdd.mdx'],
      },
      {
        id: 'proj-templates',
        name: 'modelos-prontos',
        pinned: true,
        expanded: true,
        files: Object.keys(DEMO_DECK_SOURCES)
          .filter((key) => key.startsWith('modelos-prontos/'))
          .map((key) => key.slice('modelos-prontos/'.length)),
      },
    ],
    layoutFolders: [
      {
        id: LAYOUT_LIBRARY_FOLDER_ID,
        name: LAYOUT_LIBRARY_FOLDER_NAME,
        pinned: true,
        expanded: true,
        files: builtinNames,
      },
    ],
    deckSources: { ...DEMO_DECK_SOURCES },
    layoutSources: { ...BUILTIN_LAYOUT_SOURCES },
    selectedDeck: 'apresentacao-exemplo/visao-geral.mdx',
    selectedLayout: 'painel_ia.mdl',
    trash: [],
  };
}

export function createProjectFolder(
  snapshot: WorkspaceSnapshot,
  rawFolderName: string,
  defaultLayout = 'capa.mdl',
): WorkspaceSnapshot {
  const baseName = slugifySegment(rawFolderName, 'novo-projeto');
  let folderName = baseName;
  let suffix = 2;
  const existingNames = new Set(snapshot.deckFolders.map((f) => f.name));
  while (existingNames.has(folderName)) {
    folderName = `${baseName}-${suffix}`;
    suffix += 1;
  }

  const fileName = 'slide-inicial.mdx';
  const deckKey = `${folderName}/${fileName}`;
  const title = rawFolderName.trim().length > 0 ? rawFolderName.trim() : folderName;

  const newFolder: ExplorerFolder = {
    id: `proj-${folderName}`,
    name: folderName,
    pinned: true,
    expanded: true,
    files: [fileName],
  };

  return {
    ...snapshot,
    deckFolders: [...snapshot.deckFolders, newFolder],
    deckSources: {
      ...snapshot.deckSources,
      [deckKey]: createDeckTemplate(title, defaultLayout, snapshot.layoutSources[defaultLayout]),
    },
    selectedDeck: deckKey,
  };
}

export function createDeckInFolder(
  snapshot: WorkspaceSnapshot,
  folderId: string,
  rawFileName: string,
  title: string,
  defaultLayout: string,
): WorkspaceSnapshot {
  const targetFolder = snapshot.deckFolders.find((f) => f.id === folderId);
  if (!targetFolder) {
    return snapshot;
  }

  const baseFile = ensureExtension(rawFileName, '.mdx');
  let fileName = baseFile;
  let suffix = 2;
  const existingFiles = new Set(targetFolder.files);
  while (existingFiles.has(fileName)) {
    fileName = ensureExtension(`${rawFileName}-${suffix}`, '.mdx');
    suffix += 1;
  }

  const deckKey = `${targetFolder.name}/${fileName}`;
  const updatedFolders = snapshot.deckFolders.map((folder) =>
    folder.id === folderId
      ? { ...folder, expanded: true, files: [...folder.files, fileName] }
      : folder,
  );

  return {
    ...snapshot,
    deckFolders: updatedFolders,
    deckSources: {
      ...snapshot.deckSources,
      [deckKey]: createDeckTemplate(title, defaultLayout, snapshot.layoutSources[defaultLayout]),
    },
    selectedDeck: deckKey,
  };
}

const DEFAULT_CUSTOM_LAYOUT = `[ t | t | t | t ]
[ a | a | b | b ]
[ a | a | b | b ]

default.bgcolor="#161512"
default.fontcolor="#e0dedb"
default.font="Inter"
default.padding="32,48,32,48"
t.h1.fontcolor="#d4962a"
a.bgcolor="#262421"
b.bgcolor="#302e2b"
`;

export function createLayoutFolder(
  snapshot: WorkspaceSnapshot,
  rawFolderName: string,
): WorkspaceSnapshot {
  const cleanName = rawFolderName.trim().length > 0 ? rawFolderName.trim() : 'Nova Pasta';
  const slug = slugifySegment(cleanName, 'layouts-custom');
  let folderId = `layouts-${slug}`;
  let folderName = cleanName;
  let suffix = 2;
  const existingIds = new Set(snapshot.layoutFolders.map((f) => f.id));
  const existingNames = new Set(snapshot.layoutFolders.map((f) => f.name.toLowerCase()));
  while (existingIds.has(folderId) || existingNames.has(folderName.toLowerCase())) {
    folderId = `layouts-${slug}-${suffix}`;
    folderName = `${cleanName} ${suffix}`;
    suffix += 1;
  }

  return {
    ...snapshot,
    layoutFolders: [
      ...snapshot.layoutFolders,
      {
        id: folderId,
        name: folderName,
        expanded: true,
        files: [],
      },
    ],
  };
}

export function getProjectFolderNameForDeck(deckKey: string): string | null {
  const slashIndex = deckKey.indexOf('/');
  return slashIndex > 0 ? deckKey.slice(0, slashIndex) : null;
}

export function findProjectLayoutFolder(
  snapshot: WorkspaceSnapshot,
  projectFolderName: string,
): ExplorerFolder | null {
  const cleanName = projectFolderName.trim().toLowerCase();
  if (cleanName.length === 0) {
    return null;
  }
  const slugId = `layouts-${slugifySegment(projectFolderName, 'projeto')}`;
  return (
    snapshot.layoutFolders.find(
      (folder) =>
        folder.id !== LAYOUT_LIBRARY_FOLDER_ID &&
        (folder.name.trim().toLowerCase() === cleanName || folder.id === slugId),
    ) ?? null
  );
}

export function ensureProjectLayoutFolder(
  snapshot: WorkspaceSnapshot,
  projectFolderName: string,
): { readonly snapshot: WorkspaceSnapshot; readonly folderId: string } {
  const existing = findProjectLayoutFolder(snapshot, projectFolderName);
  if (existing) {
    return { snapshot, folderId: existing.id };
  }
  const cleanName =
    projectFolderName.trim().length > 0
      ? projectFolderName.trim()
      : DEFAULT_CUSTOM_LAYOUTS_FOLDER_NAME;
  const slug = slugifySegment(cleanName, 'projeto');
  let folderId = `layouts-${slug}`;
  let suffix = 2;
  const existingIds = new Set(snapshot.layoutFolders.map((f) => f.id));
  while (existingIds.has(folderId)) {
    folderId = `layouts-${slug}-${suffix}`;
    suffix += 1;
  }
  return {
    folderId,
    snapshot: {
      ...snapshot,
      layoutFolders: [
        ...snapshot.layoutFolders,
        {
          id: folderId,
          name: cleanName,
          expanded: true,
          files: [],
        },
      ],
    },
  };
}

export function getScopedLayoutsForDeck(
  snapshot: WorkspaceSnapshot,
  deckKey: string,
): ScopedLayoutsForDeck {
  const defaultFolder = snapshot.layoutFolders.find((f) => f.id === LAYOUT_LIBRARY_FOLDER_ID);
  const defaultLayouts = (defaultFolder?.files ?? []).filter(
    (name) => name in snapshot.layoutSources,
  );
  const defaultSet = new Set(defaultLayouts);

  const projectFolderName = getProjectFolderNameForDeck(deckKey);
  const projectFolder = projectFolderName
    ? findProjectLayoutFolder(snapshot, projectFolderName)
    : null;
  const projectLayouts = (projectFolder?.files ?? []).filter(
    (name) => name in snapshot.layoutSources && !defaultSet.has(name),
  );

  return {
    projectFolderName,
    defaultLayouts,
    projectLayouts,
    allAllowed: [...defaultLayouts, ...projectLayouts],
  };
}

const STARTER_OWN_LAYOUTS: readonly string[] = [
  'capa.mdl',
  'titulo-conteudo.mdl',
  'duas-colunas.mdl',
  'diagrama.mdl',
];

export function cloneLayoutsIntoProjectFolder(
  snapshot: WorkspaceSnapshot,
  targetProjectName: string,
  sourceLayoutNames: readonly string[],
  sourceFolderName?: string,
): { readonly snapshot: WorkspaceSnapshot; readonly createdLayouts: readonly string[] } {
  const ensured = ensureProjectLayoutFolder(snapshot, targetProjectName);
  let nextSnapshot = ensured.snapshot;
  const targetSlug = slugifySegment(targetProjectName, 'projeto');
  const sourcePrefix = sourceFolderName
    ? `${slugifySegment(sourceFolderName, 'projeto')}-`
    : '';

  const nextSources: Record<string, string> = { ...nextSnapshot.layoutSources };
  const createdLayouts: string[] = [];

  for (const srcName of sourceLayoutNames) {
    const srcContent = nextSources[srcName];
    if (typeof srcContent !== 'string') {
      continue;
    }
    const strippedBase =
      sourcePrefix.length > 0 && srcName.toLowerCase().startsWith(sourcePrefix)
        ? srcName.slice(sourcePrefix.length)
        : srcName;
    const baseWithoutExt = strippedBase.replace(/\.mdl$/i, '');
    let candidate = ensureExtension(`${targetSlug}-${baseWithoutExt}`, '.mdl');
    let suffix = 2;
    while (candidate in nextSources) {
      candidate = ensureExtension(`${targetSlug}-${baseWithoutExt}-${suffix}`, '.mdl');
      suffix += 1;
    }
    nextSources[candidate] = srcContent;
    createdLayouts.push(candidate);
  }

  nextSnapshot = {
    ...nextSnapshot,
    layoutSources: nextSources,
    layoutFolders: nextSnapshot.layoutFolders.map((folder) =>
      folder.id === ensured.folderId
        ? {
            ...folder,
            expanded: true,
            files: Array.from(new Set([...folder.files, ...createdLayouts])),
          }
        : folder,
    ),
  };

  return {
    snapshot: nextSnapshot,
    createdLayouts,
  };
}

export function isBuiltinLayout(layoutName: string): boolean {
  return layoutName in BUILTIN_LAYOUT_SOURCES;
}

export function getImportableLayoutFoldersForProject(
  snapshot: WorkspaceSnapshot,
  currentProjectName: string | null,
): readonly ExplorerFolder[] {
  const currentProjectFolder = currentProjectName
    ? findProjectLayoutFolder(snapshot, currentProjectName)
    : null;
  const currentLower = currentProjectName?.trim().toLowerCase() ?? null;

  return snapshot.layoutFolders.filter((folder) => {
    if (folder.id === LAYOUT_LIBRARY_FOLDER_ID) {
      return false;
    }
    if (currentProjectFolder && folder.id === currentProjectFolder.id) {
      return false;
    }
    if (currentLower && folder.name.trim().toLowerCase() === currentLower) {
      return false;
    }
    return folder.files.some((name) => name in snapshot.layoutSources);
  });
}

export function customizeBuiltinLayoutForProject(
  snapshot: WorkspaceSnapshot,
  builtinLayoutName: string,
  targetProjectName: string,
): { readonly snapshot: WorkspaceSnapshot; readonly createdLayoutName: string | null } {
  if (!(builtinLayoutName in snapshot.layoutSources)) {
    return { snapshot, createdLayoutName: null };
  }
  const cloned = cloneLayoutsIntoProjectFolder(snapshot, targetProjectName, [builtinLayoutName]);
  const createdLayoutName = cloned.createdLayouts[0] ?? null;
  if (!createdLayoutName) {
    return { snapshot: cloned.snapshot, createdLayoutName: null };
  }
  return {
    snapshot: {
      ...cloned.snapshot,
      selectedLayout: createdLayoutName,
    },
    createdLayoutName,
  };
}

export interface CreateDeckWithProjectInput {
  readonly folderMode: 'existing' | 'new';
  readonly existingFolderId?: string;
  readonly newFolderName?: string;
  readonly layoutScheme?: NewFolderLayoutScheme;
  readonly sourceLayoutFolderId?: string;
  readonly rawFileName: string;
  readonly title: string;
  readonly defaultLayout: string;
}

export function createDeckWithProjectOptions(
  snapshot: WorkspaceSnapshot,
  input: CreateDeckWithProjectInput,
): {
  readonly snapshot: WorkspaceSnapshot;
  readonly folderId: string;
  readonly folderName: string;
  readonly createdLayouts: readonly string[];
} {
  if (input.folderMode === 'existing') {
    const targetFolder =
      snapshot.deckFolders.find((f) => f.id === input.existingFolderId) ?? snapshot.deckFolders[0];
    if (!targetFolder) {
      const created = createProjectFolder(snapshot, 'projetos', input.defaultLayout);
      const firstFolder = created.deckFolders[created.deckFolders.length - 1];
      return {
        snapshot: created,
        folderId: firstFolder?.id ?? 'proj-projetos',
        folderName: firstFolder?.name ?? 'projetos',
        createdLayouts: [],
      };
    }
    const next = createDeckInFolder(
      snapshot,
      targetFolder.id,
      input.rawFileName,
      input.title,
      input.defaultLayout,
    );
    return {
      snapshot: next,
      folderId: targetFolder.id,
      folderName: targetFolder.name,
      createdLayouts: [],
    };
  }

  const baseName = slugifySegment(input.newFolderName ?? '', 'novo-projeto');
  let folderName = baseName;
  let suffix = 2;
  const existingNames = new Set(snapshot.deckFolders.map((f) => f.name));
  while (existingNames.has(folderName)) {
    folderName = `${baseName}-${suffix}`;
    suffix += 1;
  }

  const folderId = `proj-${folderName}`;
  const newDeckFolder: ExplorerFolder = {
    id: folderId,
    name: folderName,
    pinned: true,
    expanded: true,
    files: [],
  };

  let nextSnapshot: WorkspaceSnapshot = {
    ...snapshot,
    deckFolders: [...snapshot.deckFolders, newDeckFolder],
  };

  let createdLayouts: readonly string[] = [];
  const scheme: NewFolderLayoutScheme = input.layoutScheme ?? 'default';

  if (scheme === 'own') {
    const starterNames = STARTER_OWN_LAYOUTS.filter((name) => name in nextSnapshot.layoutSources);
    const cloned = cloneLayoutsIntoProjectFolder(nextSnapshot, folderName, starterNames);
    nextSnapshot = cloned.snapshot;
    createdLayouts = cloned.createdLayouts;
  } else if (scheme === 'clone-folder') {
    const sourceFolder = nextSnapshot.layoutFolders.find(
      (f) => f.id === input.sourceLayoutFolderId,
    );
    const sourceNames = (sourceFolder?.files ?? []).filter(
      (name) => name in nextSnapshot.layoutSources,
    );
    if (sourceNames.length > 0) {
      const cloned = cloneLayoutsIntoProjectFolder(
        nextSnapshot,
        folderName,
        sourceNames,
        sourceFolder?.id === LAYOUT_LIBRARY_FOLDER_ID ? undefined : sourceFolder?.name,
      );
      nextSnapshot = cloned.snapshot;
      createdLayouts = cloned.createdLayouts;
    } else {
      const ensured = ensureProjectLayoutFolder(nextSnapshot, folderName);
      nextSnapshot = ensured.snapshot;
    }
  }

  const resolvedDefaultLayout =
    input.defaultLayout in nextSnapshot.layoutSources
      ? input.defaultLayout
      : (createdLayouts[0] ?? 'capa.mdl');

  nextSnapshot = createDeckInFolder(
    nextSnapshot,
    folderId,
    input.rawFileName,
    input.title,
    resolvedDefaultLayout,
  );

  return {
    snapshot: nextSnapshot,
    folderId,
    folderName,
    createdLayouts,
  };
}

export function createCustomLayout(
  snapshot: WorkspaceSnapshot,
  rawFileName: string,
  source: string = DEFAULT_CUSTOM_LAYOUT,
  targetFolderId?: string,
): WorkspaceSnapshot {
  const baseFile = ensureExtension(rawFileName, '.mdl');
  let fileName = baseFile;
  let suffix = 2;
  while (fileName in snapshot.layoutSources) {
    fileName = ensureExtension(`${rawFileName}-${suffix}`, '.mdl');
    suffix += 1;
  }

  let workingSnapshot = snapshot;
  let resolvedFolderId: string | undefined;

  if (targetFolderId && workingSnapshot.layoutFolders.some((f) => f.id === targetFolderId)) {
    resolvedFolderId = targetFolderId;
  } else {
    const projectName =
      getProjectFolderNameForDeck(workingSnapshot.selectedDeck) ??
      DEFAULT_CUSTOM_LAYOUTS_FOLDER_NAME;
    const ensured = ensureProjectLayoutFolder(workingSnapshot, projectName);
    workingSnapshot = ensured.snapshot;
    resolvedFolderId = ensured.folderId;
  }

  const updatedFolders: ExplorerFolder[] = workingSnapshot.layoutFolders.map((folder) =>
    folder.id === resolvedFolderId
      ? { ...folder, expanded: true, files: [...folder.files, fileName] }
      : folder,
  );

  const remainingRenamedBuiltins = (workingSnapshot.renamedBuiltinLayouts ?? []).filter(
    (n) => n !== fileName,
  );

  return {
    ...workingSnapshot,
    layoutFolders: updatedFolders,
    layoutSources: {
      ...workingSnapshot.layoutSources,
      [fileName]: source,
    },
    selectedLayout: fileName,
    ...(remainingRenamedBuiltins.length > 0
      ? { renamedBuiltinLayouts: remainingRenamedBuiltins }
      : {}),
  };
}

export function deleteCustomLayout(
  snapshot: WorkspaceSnapshot,
  layoutName: string,
): WorkspaceSnapshot {
  if (layoutName in BUILTIN_LAYOUT_SOURCES) {
    return snapshot;
  }
  const nextSources = { ...snapshot.layoutSources };
  delete nextSources[layoutName];

  const updatedFolders = snapshot.layoutFolders.map((folder) => ({
    ...folder,
    files: folder.files.filter((f) => f !== layoutName),
  }));

  const nextSelected =
    snapshot.selectedLayout === layoutName
      ? (Object.keys(nextSources)[0] ?? 'default.mdl')
      : snapshot.selectedLayout;

  return {
    ...snapshot,
    layoutFolders: updatedFolders,
    layoutSources: nextSources,
    selectedLayout: nextSelected,
  };
}

const COLOR_PREFIX_PATTERN = /^(azul|verde|claro|escuro|grafite|cinza)[_-](.+)\.mdl$/i;

const CANONICAL_LAYOUT_ALIASES: Readonly<Record<string, string>> = {
  abertura: 'capa.mdl',
  capa: 'capa.mdl',
  default: 'default.mdl',
  painel: 'painel_ia.mdl',
  painel_ia: 'painel_ia.mdl',
  diagrama: 'diagrama.mdl',
  'duas-colunas': 'duas-colunas.mdl',
  tabela: 'tabela-com-leitura.mdl',
  'tabela-com-leitura': 'tabela-com-leitura.mdl',
  etapas: 'etapas.mdl',
  evidencia: 'evidencia-comentada.mdl',
  'evidencia-comentada': 'evidencia-comentada.mdl',
  indicadores: 'indicadores.mdl',
  decisao: 'decisao.mdl',
  'titulo-conteudo': 'titulo-conteudo.mdl',
  'numero-destaque': 'numero-destaque.mdl',
  roadmap: 'roadmap.mdl',
};

/**
 * Identifica se um nome de layout é variante redundante de cor de um layout estrutural canônico
 * (ex.: `azul_capa.mdl` -> `capa.mdl`, `azul_painel.mdl` -> `painel_ia.mdl`).
 */
export function resolveRedundantColorLayoutAlias(
  layoutName: string,
): { readonly canonical: string; readonly inferredPalette: string | null } | null {
  if (layoutName in BUILTIN_LAYOUT_SOURCES) {
    return null;
  }
  const match = COLOR_PREFIX_PATTERN.exec(layoutName.trim());
  if (!match) {
    return null;
  }
  const prefix = (match[1] ?? '').toLowerCase();
  const stem = (match[2] ?? '').toLowerCase();
  const canonical = CANONICAL_LAYOUT_ALIASES[stem];
  if (!canonical) {
    return null;
  }
  const inferredPalette =
    prefix === 'azul'
      ? 'azul-camadas'
      : prefix === 'verde'
        ? 'floresta-noturna'
        : prefix === 'claro'
          ? 'claro-editorial'
          : prefix === 'grafite' || prefix === 'cinza'
            ? 'grafite-minimal'
            : null;
  return { canonical, inferredPalette };
}

function rewriteMdxLayoutAliases(
  mdxSource: string,
  aliasMap: ReadonlyMap<string, { readonly canonical: string; readonly inferredPalette: string | null }>,
): string {
  if (aliasMap.size === 0) {
    return mdxSource;
  }
  let inferredPalette: string | null = null;
  let changed = false;

  const lines = mdxSource.replace(/\r\n/g, '\n').split('\n');
  let hasPaletteLine = false;
  let inFrontmatter = lines.length >= 3 && (lines[0] ?? '').trim() === '---';
  let fenceChar: string | null = null;
  let fenceLen = 0;

  const rewrittenLines = lines.map((line, idx) => {
    const trimmed = line.trim();
    if (inFrontmatter) {
      if (idx > 0 && trimmed === '---') {
        inFrontmatter = false;
        return line;
      }
      if (/^\s*palette\s*:/i.test(line)) {
        hasPaletteLine = true;
      }
      const dlMatch = /^(\s*default_layout\s*:\s*)(.+?)(\s*)$/i.exec(line);
      if (dlMatch) {
        const refName = (dlMatch[2] ?? '').trim();
        const mapped = aliasMap.get(refName);
        if (mapped) {
          changed = true;
          if (!inferredPalette && mapped.inferredPalette) {
            inferredPalette = mapped.inferredPalette;
          }
          return `${dlMatch[1] ?? ''}${mapped.canonical}${dlMatch[3] ?? ''}`;
        }
      }
      return line;
    }

    if (fenceChar !== null) {
      if (trimmed.length >= fenceLen && [...trimmed].every((ch) => ch === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
      return line;
    }
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '```';
      fenceChar = marker[0] ?? '`';
      fenceLen = marker.length;
      return line;
    }

    const dirMatch = /^(\s*::\s*(?:layout|template)\s+)(.+?)(\s*)$/i.exec(line);
    if (dirMatch) {
      const refName = (dirMatch[2] ?? '').trim();
      const mapped = aliasMap.get(refName);
      if (mapped) {
        changed = true;
        if (!inferredPalette && mapped.inferredPalette) {
          inferredPalette = mapped.inferredPalette;
        }
        return `${dirMatch[1] ?? ''}${mapped.canonical}${dirMatch[3] ?? ''}`;
      }
    }
    return line;
  });

  if (!changed) {
    return mdxSource;
  }

  const nextMdx = rewrittenLines.join('\n');
  if (inferredPalette && !hasPaletteLine) {
    return setDeckPaletteInMdx(nextMdx, inferredPalette);
  }
  return nextMdx;
}

/**
 * Consolida todas as pastas de layouts na única biblioteca `Layouts SimpleDeck`,
 * removendo variantes redundantes de cor (`azul_*.mdl`, etc.) e migrando
 * automaticamente quaisquer decks que as referenciavam para os layouts canônicos + `palette:`.
 */
export function consolidateWorkspaceLayouts(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  const builtinNames = Object.keys(BUILTIN_LAYOUT_SOURCES);
  const aliasMap = new Map<string, { readonly canonical: string; readonly inferredPalette: string | null }>();
  const nextLayoutSources: Record<string, string> = { ...BUILTIN_LAYOUT_SOURCES };

  for (const [name, source] of Object.entries(snapshot.layoutSources)) {
    const alias = resolveRedundantColorLayoutAlias(name);
    if (alias) {
      aliasMap.set(name, alias);
      continue;
    }
    nextLayoutSources[name] = source;
  }

  const nextDeckSources: Record<string, string> = {};
  for (const [deckKey, mdx] of Object.entries(snapshot.deckSources)) {
    nextDeckSources[deckKey] = rewriteMdxLayoutAliases(mdx, aliasMap);
  }

  const renamedBuiltins = new Set(snapshot.renamedBuiltinLayouts ?? []);
  const activeBuiltinNames = builtinNames.filter((name) => !renamedBuiltins.has(name));
  const builtinSet = new Set(activeBuiltinNames);

  const customNames = Object.keys(nextLayoutSources)
    .filter((name) => !builtinSet.has(name))
    .sort((a, b) => a.localeCompare(b));

  const selectedAlias = aliasMap.get(snapshot.selectedLayout);
  const nextSelectedLayout = selectedAlias
    ? selectedAlias.canonical
    : snapshot.selectedLayout in nextLayoutSources
      ? snapshot.selectedLayout
      : 'painel_ia.mdl';

  const baseForOrganize: WorkspaceSnapshot = {
    ...snapshot,
    catalogVersion: 3,
    deckSources: nextDeckSources,
    layoutSources: nextLayoutSources,
    selectedLayout: nextSelectedLayout,
  };

  return organizeLayoutsByProject(baseForOrganize, customNames);
}

/**
 * Garante a estrutura de pastas da aba Layouts (catalogVersion 3):
 * - 1ª pasta sempre fixa no topo: `Layouts SimpleDecks` (exclusiva para os layouts padrão).
 * - Demais pastas separadas por projeto/pasta, preservando pastas customizadas já criadas
 *   e reassociando layouts customizados soltos ao projeto onde são referenciados.
 */
export function organizeLayoutsByProject(
  snapshot: WorkspaceSnapshot,
  explicitCustomNames?: readonly string[],
): WorkspaceSnapshot {
  const renamedBuiltins = new Set(snapshot.renamedBuiltinLayouts ?? []);
  const activeBuiltinNames = Object.keys(BUILTIN_LAYOUT_SOURCES).filter(
    (name) => !renamedBuiltins.has(name) && name in snapshot.layoutSources,
  );
  const builtinSet = new Set(activeBuiltinNames);

  const existingDefaultFolder = snapshot.layoutFolders.find(
    (f) => f.id === LAYOUT_LIBRARY_FOLDER_ID,
  );
  const defaultFolder: ExplorerFolder = {
    id: LAYOUT_LIBRARY_FOLDER_ID,
    name: LAYOUT_LIBRARY_FOLDER_NAME,
    pinned: true,
    expanded: existingDefaultFolder?.expanded ?? true,
    files: activeBuiltinNames,
  };

  // Mantém pastas customizadas já existentes (sem duplicar layouts built-in dentro delas)
  const customFolders: ExplorerFolder[] = [];
  const assignedCustom = new Set<string>();

  for (const folder of snapshot.layoutFolders) {
    if (
      folder.id === LAYOUT_LIBRARY_FOLDER_ID ||
      folder.id === 'layouts-padrao'
    ) {
      continue;
    }
    const cleanFiles = folder.files.filter(
      (name) => name in snapshot.layoutSources && !builtinSet.has(name) && !assignedCustom.has(name),
    );
    for (const f of cleanFiles) {
      assignedCustom.add(f);
    }
    // Se a pasta antiga se chamava 'layouts-projeto' e ficou vazia após migrar azul_*, não a mantém vazia
    if (folder.id === 'layouts-projeto' && cleanFiles.length === 0) {
      continue;
    }
    customFolders.push({
      ...folder,
      files: cleanFiles,
    });
  }

  let working: WorkspaceSnapshot = {
    ...snapshot,
    catalogVersion: 3,
    layoutFolders: [defaultFolder, ...customFolders],
  };

  // Reassocia qualquer layout não-builtin que estava misturado na pasta padrão ou órfão
  const allCustom =
    explicitCustomNames ??
    Object.keys(working.layoutSources)
      .filter((name) => !builtinSet.has(name))
      .sort((a, b) => a.localeCompare(b));

  for (const layoutName of allCustom) {
    if (assignedCustom.has(layoutName)) {
      continue;
    }
    const impacts = findDecksReferencingLayout(working, layoutName);
    const projectCounts = new Map<string, number>();
    for (const impact of impacts) {
      const proj = getProjectFolderNameForDeck(impact.deckKey);
      if (proj) {
        projectCounts.set(proj, (projectCounts.get(proj) ?? 0) + impact.matches);
      }
    }
    let bestProject = DEFAULT_CUSTOM_LAYOUTS_FOLDER_NAME;
    let bestScore = 0;
    for (const [proj, score] of projectCounts.entries()) {
      if (score > bestScore) {
        bestScore = score;
        bestProject = proj;
      }
    }

    const ensured = ensureProjectLayoutFolder(working, bestProject);
    working = {
      ...ensured.snapshot,
      layoutFolders: ensured.snapshot.layoutFolders.map((folder) =>
        folder.id === ensured.folderId
          ? {
              ...folder,
              files: Array.from(new Set([...folder.files, layoutName])),
            }
          : folder,
      ),
    };
    assignedCustom.add(layoutName);
  }

  return working;
}

function generateTrashId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function moveDeckToTrash(
  snapshot: WorkspaceSnapshot,
  deckKey: string,
  deletedAt = new Date().toISOString(),
): WorkspaceSnapshot {
  const mdxContent = snapshot.deckSources[deckKey];
  if (typeof mdxContent !== 'string') {
    return snapshot;
  }
  const slashIndex = deckKey.indexOf('/');
  const folderName = slashIndex > 0 ? deckKey.slice(0, slashIndex) : 'sem-pasta';
  const fileName = slashIndex > 0 ? deckKey.slice(slashIndex + 1) : deckKey;
  const folder = snapshot.deckFolders.find((f) => f.name === folderName);

  const nextSources = { ...snapshot.deckSources };
  delete nextSources[deckKey];

  const updatedFolders = snapshot.deckFolders.map((f) =>
    f.name === folderName ? { ...f, files: f.files.filter((name) => name !== fileName) } : f,
  );

  const remainingKeys = Object.keys(nextSources);
  const nextSelected =
    snapshot.selectedDeck === deckKey ? (remainingKeys[0] ?? '') : snapshot.selectedDeck;

  const trashed: TrashedDeckItem = {
    id: generateTrashId('trash-deck'),
    kind: 'deck',
    deletedAt,
    folderId: folder?.id ?? `proj-${slugifySegment(folderName, 'pasta')}`,
    folderName,
    fileName,
    deckKey,
    mdxContent,
  };

  return {
    ...snapshot,
    deckFolders: updatedFolders,
    deckSources: nextSources,
    selectedDeck: nextSelected,
    trash: [trashed, ...(snapshot.trash ?? [])],
  };
}

export function moveFolderToTrash(
  snapshot: WorkspaceSnapshot,
  folderId: string,
  deletedAt = new Date().toISOString(),
): WorkspaceSnapshot {
  const targetFolder = snapshot.deckFolders.find((f) => f.id === folderId);
  if (!targetFolder) {
    return snapshot;
  }

  const nextSources = { ...snapshot.deckSources };
  const removedDecks: Record<string, string> = {};
  const prefix = `${targetFolder.name}/`;

  for (const fileName of targetFolder.files) {
    const key = `${prefix}${fileName}`;
    if (key in nextSources) {
      removedDecks[fileName] = nextSources[key] ?? '';
      delete nextSources[key];
    }
  }
  // Garante captura de qualquer deck sob o mesmo prefixo de pasta
  for (const key of Object.keys(nextSources)) {
    if (key.startsWith(prefix)) {
      const fileName = key.slice(prefix.length);
      removedDecks[fileName] = nextSources[key] ?? '';
      delete nextSources[key];
    }
  }

  const remainingFolders = snapshot.deckFolders.filter((f) => f.id !== folderId);
  const remainingKeys = Object.keys(nextSources);
  const nextSelected = snapshot.selectedDeck.startsWith(prefix)
    ? (remainingKeys[0] ?? '')
    : snapshot.selectedDeck;

  const trashed: TrashedFolderItem = {
    id: generateTrashId('trash-folder'),
    kind: 'folder',
    deletedAt,
    folder: targetFolder,
    decks: removedDecks,
  };

  return {
    ...snapshot,
    deckFolders: remainingFolders,
    deckSources: nextSources,
    selectedDeck: nextSelected,
    trash: [trashed, ...(snapshot.trash ?? [])],
  };
}

export function moveLayoutToTrash(
  snapshot: WorkspaceSnapshot,
  layoutName: string,
  deletedAt = new Date().toISOString(),
): WorkspaceSnapshot {
  const mdlContent = snapshot.layoutSources[layoutName];
  if (typeof mdlContent !== 'string') {
    return snapshot;
  }

  const ownerFolder = snapshot.layoutFolders.find((f) => f.files.includes(layoutName));

  const nextSources = { ...snapshot.layoutSources };
  delete nextSources[layoutName];

  const updatedFolders = snapshot.layoutFolders.map((folder) => ({
    ...folder,
    files: folder.files.filter((f) => f !== layoutName),
  }));

  const nextSelected =
    snapshot.selectedLayout === layoutName
      ? (Object.keys(nextSources)[0] ?? '')
      : snapshot.selectedLayout;

  const hiddenBuiltins = new Set(snapshot.renamedBuiltinLayouts ?? []);
  if (layoutName in BUILTIN_LAYOUT_SOURCES) {
    hiddenBuiltins.add(layoutName);
  }

  const trashed: TrashedLayoutItem = {
    id: generateTrashId('trash-layout'),
    kind: 'layout',
    deletedAt,
    ...(ownerFolder ? { folderId: ownerFolder.id, folderName: ownerFolder.name } : {}),
    layoutName,
    mdlContent,
  };

  return {
    ...snapshot,
    layoutFolders: updatedFolders,
    layoutSources: nextSources,
    selectedLayout: nextSelected,
    trash: [trashed, ...(snapshot.trash ?? [])],
    ...(hiddenBuiltins.size > 0 ? { renamedBuiltinLayouts: Array.from(hiddenBuiltins) } : {}),
  };
}

export function moveLayoutFolderToTrash(
  snapshot: WorkspaceSnapshot,
  folderId: string,
  deletedAt = new Date().toISOString(),
): WorkspaceSnapshot {
  const targetFolder = snapshot.layoutFolders.find((f) => f.id === folderId);
  if (!targetFolder) {
    return snapshot;
  }

  const nextSources = { ...snapshot.layoutSources };
  const removedLayouts: Record<string, string> = {};
  const hiddenBuiltins = new Set(snapshot.renamedBuiltinLayouts ?? []);

  for (const fileName of targetFolder.files) {
    if (fileName in nextSources) {
      removedLayouts[fileName] = nextSources[fileName] ?? '';
      delete nextSources[fileName];
      if (fileName in BUILTIN_LAYOUT_SOURCES) {
        hiddenBuiltins.add(fileName);
      }
    }
  }

  const remainingFolders = snapshot.layoutFolders.filter((f) => f.id !== folderId);
  const nextSelected = targetFolder.files.includes(snapshot.selectedLayout)
    ? (Object.keys(nextSources)[0] ?? '')
    : snapshot.selectedLayout;

  const trashed: TrashedLayoutFolderItem = {
    id: generateTrashId('trash-layout-folder'),
    kind: 'layout-folder',
    deletedAt,
    folder: targetFolder,
    layouts: removedLayouts,
  };

  return {
    ...snapshot,
    layoutFolders: remainingFolders,
    layoutSources: nextSources,
    selectedLayout: nextSelected,
    trash: [trashed, ...(snapshot.trash ?? [])],
    ...(hiddenBuiltins.size > 0 ? { renamedBuiltinLayouts: Array.from(hiddenBuiltins) } : {}),
  };
}

export function restoreFromTrash(
  snapshot: WorkspaceSnapshot,
  trashId: string,
): WorkspaceSnapshot {
  const trashList = snapshot.trash ?? [];
  const item = trashList.find((t) => t.id === trashId);
  if (!item) {
    return snapshot;
  }
  const remainingTrash = trashList.filter((t) => t.id !== trashId);

  if (item.kind === 'layout-folder') {
    const existingIds = new Set(snapshot.layoutFolders.map((f) => f.id));
    const existingNames = new Set(snapshot.layoutFolders.map((f) => f.name.toLowerCase()));
    let restoredName = item.folder.name;
    let restoredId = item.folder.id;
    let suffix = 2;
    while (existingIds.has(restoredId) || existingNames.has(restoredName.toLowerCase())) {
      restoredName = `${item.folder.name} (${suffix})`;
      restoredId = `${item.folder.id}-${suffix}`;
      suffix += 1;
    }

    const nextSources: Record<string, string> = { ...snapshot.layoutSources };
    const restoredFiles: string[] = [];
    const hiddenBuiltins = new Set(snapshot.renamedBuiltinLayouts ?? []);

    for (const [origName, content] of Object.entries(item.layouts)) {
      let targetFile = origName;
      let fileSuffix = 2;
      while (targetFile in nextSources) {
        const stem = origName.replace(/\.mdl$/i, '');
        targetFile = ensureExtension(`${stem}-restaurado-${fileSuffix}`, '.mdl');
        fileSuffix += 1;
      }
      nextSources[targetFile] = content;
      restoredFiles.push(targetFile);
      hiddenBuiltins.delete(targetFile);
    }

    const restoredFolder: ExplorerFolder = {
      ...item.folder,
      id: restoredId,
      name: restoredName,
      expanded: true,
      files: restoredFiles,
    };

    return {
      ...snapshot,
      layoutFolders: [...snapshot.layoutFolders, restoredFolder],
      layoutSources: nextSources,
      selectedLayout: restoredFiles[0] ?? snapshot.selectedLayout,
      trash: remainingTrash,
      ...(hiddenBuiltins.size > 0 ? { renamedBuiltinLayouts: Array.from(hiddenBuiltins) } : {}),
    };
  }

  if (item.kind === 'layout') {
    let restoredName = item.layoutName;
    let suffix = 2;
    while (restoredName in snapshot.layoutSources) {
      const stem = item.layoutName.replace(/\.mdl$/i, '');
      restoredName = ensureExtension(`${stem}-restaurado-${suffix}`, '.mdl');
      suffix += 1;
    }

    const preferredFolderId =
      (item.folderId && snapshot.layoutFolders.some((f) => f.id === item.folderId)
        ? item.folderId
        : undefined) ??
      (snapshot.layoutFolders.some((f) => f.id === LAYOUT_LIBRARY_FOLDER_ID)
        ? LAYOUT_LIBRARY_FOLDER_ID
        : snapshot.layoutFolders[0]?.id);

    const nextLayoutFolders: ExplorerFolder[] = preferredFolderId
      ? snapshot.layoutFolders.map((folder) =>
          folder.id === preferredFolderId
            ? {
                ...folder,
                expanded: true,
                files: Array.from(new Set([...folder.files, restoredName])),
              }
            : folder,
        )
      : [
          {
            id: item.folderId ?? LAYOUT_LIBRARY_FOLDER_ID,
            name: item.folderName ?? LAYOUT_LIBRARY_FOLDER_NAME,
            pinned: true,
            expanded: true,
            files: [restoredName],
          },
        ];

    const hiddenBuiltins = new Set(snapshot.renamedBuiltinLayouts ?? []);
    hiddenBuiltins.delete(restoredName);

    return {
      ...snapshot,
      layoutFolders: nextLayoutFolders,
      layoutSources: {
        ...snapshot.layoutSources,
        [restoredName]: item.mdlContent,
      },
      selectedLayout: restoredName,
      trash: remainingTrash,
      ...(hiddenBuiltins.size > 0 ? { renamedBuiltinLayouts: Array.from(hiddenBuiltins) } : {}),
    };
  }

  if (item.kind === 'deck') {
    let targetFolder =
      snapshot.deckFolders.find((f) => f.id === item.folderId) ??
      snapshot.deckFolders.find((f) => f.name === item.folderName);

    let nextFolders: ExplorerFolder[] = [...snapshot.deckFolders];
    if (!targetFolder) {
      targetFolder = {
        id: item.folderId,
        name: item.folderName,
        pinned: true,
        expanded: true,
        files: [],
      };
      nextFolders = [...nextFolders, targetFolder];
    }

    let restoredFileName = item.fileName;
    let suffix = 2;
    const existingSet = new Set(targetFolder.files);
    while (
      existingSet.has(restoredFileName) ||
      `${targetFolder.name}/${restoredFileName}` in snapshot.deckSources
    ) {
      const stem = item.fileName.replace(/\.mdx$/i, '');
      restoredFileName = ensureExtension(`${stem}-restaurado-${suffix}`, '.mdx');
      suffix += 1;
    }

    const restoredKey = `${targetFolder.name}/${restoredFileName}`;
    nextFolders = nextFolders.map((f) =>
      f.id === targetFolder.id
        ? { ...f, expanded: true, files: [...f.files, restoredFileName] }
        : f,
    );

    return {
      ...snapshot,
      deckFolders: nextFolders,
      deckSources: {
        ...snapshot.deckSources,
        [restoredKey]: item.mdxContent,
      },
      selectedDeck: restoredKey,
      trash: remainingTrash,
    };
  }

  // Restauração de pasta inteira
  const existingNames = new Set(snapshot.deckFolders.map((f) => f.name));
  const existingIds = new Set(snapshot.deckFolders.map((f) => f.id));
  let restoredFolderName = item.folder.name;
  let suffix = 2;
  while (existingNames.has(restoredFolderName)) {
    restoredFolderName = `${item.folder.name}-${suffix}`;
    suffix += 1;
  }
  let restoredFolderId = item.folder.id;
  if (existingIds.has(restoredFolderId)) {
    restoredFolderId = `proj-${restoredFolderName}`;
  }

  const fileNames = Array.from(
    new Set([...item.folder.files, ...Object.keys(item.decks)]),
  );
  const nextSources: Record<string, string> = { ...snapshot.deckSources };
  for (const fileName of fileNames) {
    if (fileName in item.decks) {
      nextSources[`${restoredFolderName}/${fileName}`] = item.decks[fileName] ?? '';
    }
  }

  const restoredFolder: ExplorerFolder = {
    ...item.folder,
    id: restoredFolderId,
    name: restoredFolderName,
    expanded: true,
    files: fileNames.filter((f) => `${restoredFolderName}/${f}` in nextSources),
  };

  const firstDeckKey = restoredFolder.files[0]
    ? `${restoredFolderName}/${restoredFolder.files[0]}`
    : snapshot.selectedDeck;

  return {
    ...snapshot,
    deckFolders: [...snapshot.deckFolders, restoredFolder],
    deckSources: nextSources,
    selectedDeck: firstDeckKey,
    trash: remainingTrash,
  };
}

export function permanentlyDeleteFromTrash(
  snapshot: WorkspaceSnapshot,
  trashId: string,
): WorkspaceSnapshot {
  return {
    ...snapshot,
    trash: (snapshot.trash ?? []).filter((t) => t.id !== trashId),
  };
}

export function emptyTrash(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  return {
    ...snapshot,
    trash: [],
  };
}

export interface LayoutReferenceImpact {
  readonly deckKey: string;
  readonly matches: number;
}

export type RenameDeckResult =
  | {
      readonly ok: true;
      readonly snapshot: WorkspaceSnapshot;
      readonly newDeckKey: string;
      readonly newFileName: string;
    }
  | { readonly ok: false; readonly reason: 'NOT_FOUND' | 'SAME_NAME' | 'DUPLICATE' };

export type RenameLayoutResult =
  | {
      readonly ok: true;
      readonly snapshot: WorkspaceSnapshot;
      readonly newName: string;
      readonly updatedDeckCount: number;
    }
  | { readonly ok: false; readonly reason: 'NOT_FOUND' | 'SAME_NAME' | 'DUPLICATE' };

function scanOrRewriteLayoutRefsInMdx(
  mdxSource: string,
  oldLayoutName: string,
  newLayoutName?: string,
): { readonly matches: number; readonly content: string } {
  const lines = mdxSource.replace(/\r\n/g, '\n').split('\n');
  let matches = 0;
  let inFrontmatter = lines.length >= 3 && (lines[0] ?? '').trim() === '---';
  let fenceChar: string | null = null;
  let fenceLen = 0;

  const outLines = lines.map((line, idx) => {
    const trimmed = line.trim();
    if (inFrontmatter) {
      if (idx > 0 && trimmed === '---') {
        inFrontmatter = false;
        return line;
      }
      const dlMatch = /^(\s*default_layout\s*:\s*)(['"]?)(.+?)\2(\s*)$/i.exec(line);
      if (dlMatch && (dlMatch[3] ?? '').trim() === oldLayoutName) {
        matches += 1;
        return newLayoutName !== undefined
          ? `${dlMatch[1] ?? ''}${dlMatch[2] ?? ''}${newLayoutName}${dlMatch[2] ?? ''}${dlMatch[4] ?? ''}`
          : line;
      }
      return line;
    }

    if (fenceChar !== null) {
      if (trimmed.length >= fenceLen && [...trimmed].every((ch) => ch === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
      return line;
    }
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '```';
      fenceChar = marker[0] ?? '`';
      fenceLen = marker.length;
      return line;
    }

    const dirMatch = /^(\s*::\s*(?:layout|template)\s+)(.+?)(\s*)$/i.exec(line);
    if (dirMatch && (dirMatch[2] ?? '').trim() === oldLayoutName) {
      matches += 1;
      return newLayoutName !== undefined
        ? `${dirMatch[1] ?? ''}${newLayoutName}${dirMatch[3] ?? ''}`
        : line;
    }

    return line;
  });

  return {
    matches,
    content: newLayoutName !== undefined && matches > 0 ? outLines.join('\n') : mdxSource,
  };
}

/**
 * Varre toda a biblioteca de apresentações e retorna todos os decks que referenciam `layoutName`
 * em `default_layout:` ou em diretivas `:: layout` / `:: template` (fora de cercas de código).
 */
export function findDecksReferencingLayout(
  snapshot: WorkspaceSnapshot,
  layoutName: string,
): readonly LayoutReferenceImpact[] {
  const impacts: LayoutReferenceImpact[] = [];
  for (const [deckKey, mdx] of Object.entries(snapshot.deckSources)) {
    const { matches } = scanOrRewriteLayoutRefsInMdx(mdx, layoutName);
    if (matches > 0) {
      impacts.push({ deckKey, matches });
    }
  }
  return impacts.sort((a, b) => a.deckKey.localeCompare(b.deckKey));
}

export type RenameFolderResult =
  | { readonly ok: true; readonly snapshot: WorkspaceSnapshot; readonly newName: string }
  | { readonly ok: false; readonly reason: 'NOT_FOUND' | 'SAME_NAME' | 'DUPLICATE' };

export function renameDeckFolder(
  snapshot: WorkspaceSnapshot,
  folderId: string,
  rawNewName: string,
): RenameFolderResult {
  const target = snapshot.deckFolders.find((f) => f.id === folderId);
  if (!target) {
    return { ok: false, reason: 'NOT_FOUND' };
  }
  const newFolderName = slugifySegment(rawNewName, target.name);
  if (newFolderName === target.name) {
    return { ok: false, reason: 'SAME_NAME' };
  }
  if (snapshot.deckFolders.some((f) => f.id !== folderId && f.name === newFolderName)) {
    return { ok: false, reason: 'DUPLICATE' };
  }

  const oldPrefix = `${target.name}/`;
  const newPrefix = `${newFolderName}/`;
  const nextDeckSources: Record<string, string> = {};
  for (const [key, val] of Object.entries(snapshot.deckSources)) {
    nextDeckSources[key.startsWith(oldPrefix) ? `${newPrefix}${key.slice(oldPrefix.length)}` : key] =
      val;
  }

  const nextSelectedDeck = snapshot.selectedDeck.startsWith(oldPrefix)
    ? `${newPrefix}${snapshot.selectedDeck.slice(oldPrefix.length)}`
    : snapshot.selectedDeck;

  const linkedLayoutFolder = findProjectLayoutFolder(snapshot, target.name);
  const nextLayoutFolders = linkedLayoutFolder
    ? snapshot.layoutFolders.map((f) =>
        f.id === linkedLayoutFolder.id ? { ...f, name: newFolderName } : f,
      )
    : snapshot.layoutFolders;

  return {
    ok: true,
    newName: newFolderName,
    snapshot: {
      ...snapshot,
      deckFolders: snapshot.deckFolders.map((f) =>
        f.id === folderId ? { ...f, name: newFolderName } : f,
      ),
      layoutFolders: nextLayoutFolders,
      deckSources: nextDeckSources,
      selectedDeck: nextSelectedDeck,
    },
  };
}

export function renameLayoutFolder(
  snapshot: WorkspaceSnapshot,
  folderId: string,
  rawNewName: string,
): RenameFolderResult {
  const target = snapshot.layoutFolders.find((f) => f.id === folderId);
  if (!target) {
    return { ok: false, reason: 'NOT_FOUND' };
  }
  const newName = rawNewName.trim();
  if (newName.length === 0 || newName === target.name) {
    return { ok: false, reason: 'SAME_NAME' };
  }
  if (
    snapshot.layoutFolders.some(
      (f) => f.id !== folderId && f.name.toLowerCase() === newName.toLowerCase(),
    )
  ) {
    return { ok: false, reason: 'DUPLICATE' };
  }

  return {
    ok: true,
    newName,
    snapshot: {
      ...snapshot,
      layoutFolders: snapshot.layoutFolders.map((f) =>
        f.id === folderId ? { ...f, name: newName } : f,
      ),
    },
  };
}

export function renameDeck(
  snapshot: WorkspaceSnapshot,
  oldDeckKey: string,
  rawNewName: string,
): RenameDeckResult {
  const mdxContent = snapshot.deckSources[oldDeckKey];
  if (typeof mdxContent !== 'string') {
    return { ok: false, reason: 'NOT_FOUND' };
  }
  const slashIndex = oldDeckKey.indexOf('/');
  const folderName = slashIndex > 0 ? oldDeckKey.slice(0, slashIndex) : '';
  const oldFileName = slashIndex > 0 ? oldDeckKey.slice(slashIndex + 1) : oldDeckKey;

  const newFileName = ensureExtension(rawNewName, '.mdx');
  if (newFileName === oldFileName) {
    return { ok: false, reason: 'SAME_NAME' };
  }
  const newDeckKey = folderName ? `${folderName}/${newFileName}` : newFileName;
  if (newDeckKey in snapshot.deckSources) {
    return { ok: false, reason: 'DUPLICATE' };
  }

  const nextSources: Record<string, string> = {};
  for (const [k, v] of Object.entries(snapshot.deckSources)) {
    nextSources[k === oldDeckKey ? newDeckKey : k] = v;
  }

  const nextFolders = snapshot.deckFolders.map((folder) =>
    folder.name === folderName
      ? {
          ...folder,
          files: folder.files.map((f) => (f === oldFileName ? newFileName : f)),
        }
      : folder,
  );

  return {
    ok: true,
    newDeckKey,
    newFileName,
    snapshot: {
      ...snapshot,
      deckFolders: nextFolders,
      deckSources: nextSources,
      selectedDeck: snapshot.selectedDeck === oldDeckKey ? newDeckKey : snapshot.selectedDeck,
    },
  };
}

export type CreateEmptyProjectFolderResult =
  | {
      readonly ok: true;
      readonly snapshot: WorkspaceSnapshot;
      readonly folder: ExplorerFolder;
    }
  | { readonly ok: false; readonly reason: 'EMPTY_NAME' | 'DUPLICATE' };

/**
 * Cria uma nova pasta de projeto vazia (sem criar apresentação inicial automática),
 * pronta para receber apresentações criadas depois ou migradas de outra pasta.
 */
export function createEmptyProjectFolder(
  snapshot: WorkspaceSnapshot,
  rawFolderName: string,
): CreateEmptyProjectFolderResult {
  const trimmed = rawFolderName.trim();
  if (trimmed.length === 0) {
    return { ok: false, reason: 'EMPTY_NAME' };
  }
  const folderName = slugifySegment(trimmed, 'novo-projeto');
  if (snapshot.deckFolders.some((f) => f.name.toLowerCase() === folderName.toLowerCase())) {
    return { ok: false, reason: 'DUPLICATE' };
  }

  let folderId = `proj-${folderName}`;
  let suffix = 2;
  const existingIds = new Set(snapshot.deckFolders.map((f) => f.id));
  while (existingIds.has(folderId)) {
    folderId = `proj-${folderName}-${suffix}`;
    suffix += 1;
  }

  const folder: ExplorerFolder = {
    id: folderId,
    name: folderName,
    pinned: true,
    expanded: true,
    files: [],
  };

  return {
    ok: true,
    folder,
    snapshot: {
      ...snapshot,
      deckFolders: [...snapshot.deckFolders, folder],
    },
  };
}

/**
 * Extrai, em ordem de aparição e sem duplicatas, todos os layouts referenciados
 * no frontmatter (`default_layout:`) e em diretivas `:: layout` / `:: template`
 * de um arquivo `.mdx` (ignorando cercas de código).
 */
export function extractReferencedLayoutsFromMdx(mdxSource: string): readonly string[] {
  const lines = mdxSource.replace(/\r\n/g, '\n').split('\n');
  const refs: string[] = [];
  const seen = new Set<string>();
  let inFrontmatter = lines.length >= 3 && (lines[0] ?? '').trim() === '---';
  let fenceChar: string | null = null;
  let fenceLen = 0;

  const pushRef = (raw: string): void => {
    const cleaned = raw.trim().replace(/^['"]|['"]$/g, '').trim();
    if (cleaned.length > 0 && !seen.has(cleaned)) {
      seen.add(cleaned);
      refs.push(cleaned);
    }
  };

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx] ?? '';
    const trimmed = line.trim();

    if (inFrontmatter) {
      if (idx > 0 && trimmed === '---') {
        inFrontmatter = false;
        continue;
      }
      const dlMatch = /^\s*default_layout\s*:\s*(.+?)\s*$/i.exec(line);
      if (dlMatch && dlMatch[1]) {
        pushRef(dlMatch[1]);
      }
      continue;
    }

    if (fenceChar !== null) {
      if (trimmed.length >= fenceLen && [...trimmed].every((ch) => ch === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }

    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '```';
      fenceChar = marker[0] ?? '`';
      fenceLen = marker.length;
      continue;
    }

    const dirMatch = /^\s*::\s*(?:layout|template)\s+(.+?)\s*$/i.exec(line);
    if (dirMatch && dirMatch[1]) {
      pushRef(dirMatch[1]);
    }
  }

  return refs;
}

export interface DeckMigrationLayoutPlan {
  /** Layouts customizados exclusivos deste deck: serão movidos mantendo o nome. */
  readonly movedLayouts: readonly string[];
  /** Layouts customizados também usados por outros decks: serão clonados para o destino. */
  readonly clonedLayouts: readonly string[];
  /** Layouts customizados que já pertencem à pasta irmã de layouts do destino. */
  readonly alreadyInTargetLayouts: readonly string[];
  /** Layouts oficiais (`Layouts SimpleDecks`), globais a qualquer projeto. */
  readonly builtinLayouts: readonly string[];
}

export function inspectDeckMigrationLayouts(
  snapshot: WorkspaceSnapshot,
  deckKey: string,
  targetFolderName?: string,
): DeckMigrationLayoutPlan {
  const mdxSource = snapshot.deckSources[deckKey];
  if (typeof mdxSource !== 'string') {
    return {
      movedLayouts: [],
      clonedLayouts: [],
      alreadyInTargetLayouts: [],
      builtinLayouts: [],
    };
  }

  const refs = extractReferencedLayoutsFromMdx(mdxSource);
  const targetLayoutFolder =
    targetFolderName && targetFolderName.trim().length > 0
      ? findProjectLayoutFolder(snapshot, targetFolderName)
      : null;
  const targetFolderFileSet = new Set(targetLayoutFolder?.files ?? []);

  const movedLayouts: string[] = [];
  const clonedLayouts: string[] = [];
  const alreadyInTargetLayouts: string[] = [];
  const builtinLayouts: string[] = [];

  for (const ref of refs) {
    if (isBuiltinLayout(ref)) {
      builtinLayouts.push(ref);
      continue;
    }
    if (!(ref in snapshot.layoutSources)) {
      continue;
    }
    if (targetFolderFileSet.has(ref)) {
      alreadyInTargetLayouts.push(ref);
      continue;
    }
    const otherUsages = findDecksReferencingLayout(snapshot, ref).filter(
      (impact) => impact.deckKey !== deckKey,
    );
    if (otherUsages.length > 0) {
      clonedLayouts.push(ref);
    } else {
      movedLayouts.push(ref);
    }
  }

  return {
    movedLayouts,
    clonedLayouts,
    alreadyInTargetLayouts,
    builtinLayouts,
  };
}

export interface MoveDeckToFolderInput {
  readonly deckKey: string;
  readonly destinationMode: 'existing' | 'new';
  readonly existingFolderId?: string;
  readonly newFolderName?: string;
}

export interface ClonedLayoutMapping {
  readonly from: string;
  readonly to: string;
}

export type MoveDeckToFolderResult =
  | {
      readonly ok: true;
      readonly snapshot: WorkspaceSnapshot;
      readonly oldDeckKey: string;
      readonly newDeckKey: string;
      readonly targetFolderName: string;
      readonly movedLayouts: readonly string[];
      readonly clonedLayouts: readonly ClonedLayoutMapping[];
    }
  | {
      readonly ok: false;
      readonly reason:
        | 'NOT_FOUND'
        | 'INVALID_TARGET_FOLDER'
        | 'DUPLICATE_FOLDER'
        | 'SAME_FOLDER'
        | 'DUPLICATE_DECK';
    };

/**
 * Migra uma apresentação `.mdx` para outra pasta (existente ou criada no ato),
 * levando automaticamente os layouts customizados necessários para a pasta
 * irmã de layouts do destino (`<destino>/layouts/` no disco):
 * - Layouts exclusivos do deck são movidos preservando o nome.
 * - Layouts compartilhados com outros decks são clonados para o destino e as
 *   referências no `.mdx` migrado são reescritas automaticamente.
 */
export function moveDeckToFolder(
  snapshot: WorkspaceSnapshot,
  input: MoveDeckToFolderInput,
): MoveDeckToFolderResult {
  const originalMdx = snapshot.deckSources[input.deckKey];
  if (typeof originalMdx !== 'string') {
    return { ok: false, reason: 'NOT_FOUND' };
  }

  const slashIndex = input.deckKey.indexOf('/');
  const sourceFolderName = slashIndex > 0 ? input.deckKey.slice(0, slashIndex) : '';
  const fileName = slashIndex > 0 ? input.deckKey.slice(slashIndex + 1) : input.deckKey;

  let working = snapshot;
  let targetFolder: ExplorerFolder | undefined;

  if (input.destinationMode === 'new') {
    const created = createEmptyProjectFolder(working, input.newFolderName ?? '');
    if (!created.ok) {
      return {
        ok: false,
        reason: created.reason === 'DUPLICATE' ? 'DUPLICATE_FOLDER' : 'INVALID_TARGET_FOLDER',
      };
    }
    working = created.snapshot;
    targetFolder = created.folder;
  } else {
    targetFolder = working.deckFolders.find((f) => f.id === input.existingFolderId);
    if (!targetFolder) {
      return { ok: false, reason: 'INVALID_TARGET_FOLDER' };
    }
  }

  if (targetFolder.name === sourceFolderName) {
    return { ok: false, reason: 'SAME_FOLDER' };
  }

  const newDeckKey = `${targetFolder.name}/${fileName}`;
  if (newDeckKey in working.deckSources || targetFolder.files.includes(fileName)) {
    return { ok: false, reason: 'DUPLICATE_DECK' };
  }

  const plan = inspectDeckMigrationLayouts(working, input.deckKey, targetFolder.name);
  let nextMdx = originalMdx;
  const clonedMappings: ClonedLayoutMapping[] = [];

  if (plan.movedLayouts.length > 0 || plan.clonedLayouts.length > 0) {
    const ensured = ensureProjectLayoutFolder(working, targetFolder.name);
    working = ensured.snapshot;

    const movedSet = new Set(plan.movedLayouts);
    if (movedSet.size > 0) {
      working = {
        ...working,
        layoutFolders: working.layoutFolders.map((folder) => {
          if (folder.id === LAYOUT_LIBRARY_FOLDER_ID) {
            return folder;
          }
          if (folder.id === ensured.folderId) {
            return {
              ...folder,
              expanded: true,
              files: Array.from(new Set([...folder.files, ...plan.movedLayouts])),
            };
          }
          return {
            ...folder,
            files: folder.files.filter((f) => !movedSet.has(f)),
          };
        }),
      };
    }

    if (plan.clonedLayouts.length > 0) {
      const cloned = cloneLayoutsIntoProjectFolder(
        working,
        targetFolder.name,
        plan.clonedLayouts,
        sourceFolderName || undefined,
      );
      working = cloned.snapshot;
      for (let i = 0; i < plan.clonedLayouts.length; i += 1) {
        const fromName = plan.clonedLayouts[i];
        const toName = cloned.createdLayouts[i];
        if (fromName && toName) {
          clonedMappings.push({ from: fromName, to: toName });
          nextMdx = scanOrRewriteLayoutRefsInMdx(nextMdx, fromName, toName).content;
        }
      }
    }
  }

  const nextDeckSources: Record<string, string> = {};
  for (const [k, v] of Object.entries(working.deckSources)) {
    if (k === input.deckKey) {
      nextDeckSources[newDeckKey] = nextMdx;
    } else {
      nextDeckSources[k] = v;
    }
  }

  const nextDeckFolders = working.deckFolders.map((folder) => {
    if (folder.name === sourceFolderName) {
      return {
        ...folder,
        files: folder.files.filter((f) => f !== fileName),
      };
    }
    if (folder.id === targetFolder.id) {
      return {
        ...folder,
        expanded: true,
        files: [...folder.files, fileName],
      };
    }
    return folder;
  });

  return {
    ok: true,
    oldDeckKey: input.deckKey,
    newDeckKey,
    targetFolderName: targetFolder.name,
    movedLayouts: plan.movedLayouts,
    clonedLayouts: clonedMappings,
    snapshot: {
      ...working,
      deckFolders: nextDeckFolders,
      deckSources: nextDeckSources,
      selectedDeck: working.selectedDeck === input.deckKey ? newDeckKey : working.selectedDeck,
    },
  };
}

export function updateLayoutReferencesInDecks(
  snapshot: WorkspaceSnapshot,
  oldLayoutName: string,
  newLayoutName: string,
): { readonly snapshot: WorkspaceSnapshot; readonly updatedDeckCount: number } {
  const nextDeckSources: Record<string, string> = {};
  let updatedDeckCount = 0;

  for (const [deckKey, mdx] of Object.entries(snapshot.deckSources)) {
    const res = scanOrRewriteLayoutRefsInMdx(mdx, oldLayoutName, newLayoutName);
    nextDeckSources[deckKey] = res.content;
    if (res.matches > 0) {
      updatedDeckCount += 1;
    }
  }

  return {
    updatedDeckCount,
    snapshot: {
      ...snapshot,
      deckSources: nextDeckSources,
    },
  };
}

export function renameLayout(
  snapshot: WorkspaceSnapshot,
  oldLayoutName: string,
  rawNewName: string,
  options: { readonly updateReferences: boolean },
): RenameLayoutResult {
  const source = snapshot.layoutSources[oldLayoutName];
  if (typeof source !== 'string') {
    return { ok: false, reason: 'NOT_FOUND' };
  }

  const newName = ensureExtension(rawNewName, '.mdl');
  if (newName === oldLayoutName) {
    return { ok: false, reason: 'SAME_NAME' };
  }
  if (newName in snapshot.layoutSources) {
    return { ok: false, reason: 'DUPLICATE' };
  }

  const nextLayoutSources: Record<string, string> = {};
  for (const [k, v] of Object.entries(snapshot.layoutSources)) {
    nextLayoutSources[k === oldLayoutName ? newName : k] = v;
  }

  const nextLayoutFolders = snapshot.layoutFolders.map((folder) => ({
    ...folder,
    files: folder.files.map((f) => (f === oldLayoutName ? newName : f)),
  }));

  const renamedBuiltinsSet = new Set(snapshot.renamedBuiltinLayouts ?? []);
  if (oldLayoutName in BUILTIN_LAYOUT_SOURCES) {
    renamedBuiltinsSet.add(oldLayoutName);
  }
  renamedBuiltinsSet.delete(newName);

  let nextSnapshot: WorkspaceSnapshot = {
    ...snapshot,
    layoutFolders: nextLayoutFolders,
    layoutSources: nextLayoutSources,
    selectedLayout: snapshot.selectedLayout === oldLayoutName ? newName : snapshot.selectedLayout,
    ...(renamedBuiltinsSet.size > 0
      ? { renamedBuiltinLayouts: Array.from(renamedBuiltinsSet) }
      : {}),
  };

  let updatedDeckCount = 0;
  if (options.updateReferences) {
    const refUpdate = updateLayoutReferencesInDecks(nextSnapshot, oldLayoutName, newName);
    nextSnapshot = refUpdate.snapshot;
    updatedDeckCount = refUpdate.updatedDeckCount;
  }

  return {
    ok: true,
    newName,
    updatedDeckCount,
    snapshot: nextSnapshot,
  };
}

export function deleteDeck(snapshot: WorkspaceSnapshot, deckKey: string): WorkspaceSnapshot {
  const nextSources = { ...snapshot.deckSources };
  delete nextSources[deckKey];

  const slashIndex = deckKey.indexOf('/');
  const folderName = slashIndex > 0 ? deckKey.slice(0, slashIndex) : '';
  const fileName = slashIndex > 0 ? deckKey.slice(slashIndex + 1) : deckKey;

  const updatedFolders = snapshot.deckFolders.map((folder) =>
    folder.name === folderName
      ? { ...folder, files: folder.files.filter((f) => f !== fileName) }
      : folder,
  );

  const remainingKeys = Object.keys(nextSources);
  const nextSelected =
    snapshot.selectedDeck === deckKey ? (remainingKeys[0] ?? '') : snapshot.selectedDeck;

  return {
    ...snapshot,
    deckFolders: updatedFolders,
    deckSources: nextSources,
    selectedDeck: nextSelected,
  };
}

export function importExternalFolder(
  snapshot: WorkspaceSnapshot,
  rawFolderName: string,
  decks: Readonly<Record<string, string>>,
  layouts: Readonly<Record<string, string>>,
): WorkspaceSnapshot {
  const folderName = slugifySegment(rawFolderName, 'pasta-local');
  const deckFileNames = Object.keys(decks).sort();
  const layoutFileNames = Object.keys(layouts).sort();

  const nextDeckSources: Record<string, string> = { ...snapshot.deckSources };
  for (const fileName of deckFileNames) {
    nextDeckSources[`${folderName}/${fileName}`] = decks[fileName] ?? '';
  }

  const nextLayoutSources: Record<string, string> = { ...snapshot.layoutSources };
  const addedLayoutNames: string[] = [];
  for (const fileName of layoutFileNames) {
    nextLayoutSources[fileName] = layouts[fileName] ?? '';
    if (!(fileName in snapshot.layoutSources)) {
      addedLayoutNames.push(fileName);
    }
  }

  const existingFolder = snapshot.deckFolders.find((f) => f.name === folderName);
  const nextDeckFolders: ExplorerFolder[] = existingFolder
    ? snapshot.deckFolders.map((f) =>
        f.name === folderName
          ? {
              ...f,
              expanded: true,
              files: Array.from(new Set([...f.files, ...deckFileNames])),
            }
          : f,
      )
    : [
        ...snapshot.deckFolders,
        {
          id: `proj-${folderName}`,
          name: folderName,
          pinned: true,
          expanded: true,
          files: deckFileNames,
        },
      ];

  const customAddedLayouts = addedLayoutNames.filter((name) => !(name in BUILTIN_LAYOUT_SOURCES));
  let workingForLayouts: WorkspaceSnapshot = {
    ...snapshot,
    deckFolders: nextDeckFolders,
    deckSources: nextDeckSources,
    layoutSources: nextLayoutSources,
  };
  if (customAddedLayouts.length > 0) {
    const ensured = ensureProjectLayoutFolder(workingForLayouts, folderName);
    workingForLayouts = {
      ...ensured.snapshot,
      layoutFolders: ensured.snapshot.layoutFolders.map((f) =>
        f.id === ensured.folderId
          ? {
              ...f,
              expanded: true,
              files: Array.from(new Set([...f.files, ...customAddedLayouts])),
            }
          : f,
      ),
    };
  }

  const firstDeck = deckFileNames[0] ? `${folderName}/${deckFileNames[0]}` : snapshot.selectedDeck;

  return {
    ...workingForLayouts,
    selectedDeck: firstDeck,
  };
}
