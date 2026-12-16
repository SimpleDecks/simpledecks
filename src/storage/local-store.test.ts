import { describe, expect, it } from 'vitest';
import { compileDeck, parseLsd } from '../domain/index.js';
import {
  loadWorkspace,
  saveWorkspace,
  type KeyValueStoreAdapter,
} from './local-store.js';
import {
  createCustomLayout,
  createDeckInFolder,
  createDeckWithProjectOptions,
  createDefaultWorkspaceSnapshot,
  createEmptyProjectFolder,
  createLayoutFolder,
  createProjectFolder,
  customizeBuiltinLayoutForProject,
  deleteCustomLayout,
  deleteDeck,
  emptyTrash,
  ensureProjectLayoutFolder,
  extractReferencedLayoutsFromMdx,
  findDecksReferencingLayout,
  getImportableLayoutFoldersForProject,
  getScopedLayoutsForDeck,
  importExternalFolder,
  inspectDeckMigrationLayouts,
  isBuiltinLayout,
  LAYOUT_LIBRARY_FOLDER_ID,
  LAYOUT_LIBRARY_FOLDER_NAME,
  moveDeckToFolder,
  moveDeckToTrash,
  moveFolderToTrash,
  moveLayoutFolderToTrash,
  moveLayoutToTrash,
  permanentlyDeleteFromTrash,
  renameDeck,
  renameDeckFolder,
  renameLayout,
  renameLayoutFolder,
  restoreFromTrash,
  setDeckDefaultLayout,
  updateLayoutReferencesInDecks,
} from './workspace-ops.js';

function createMemoryAdapter(): KeyValueStoreAdapter {
  const map = new Map<string, string>();
  return {
    async getItem(key: string): Promise<string | null> {
      return map.get(key) ?? null;
    },
    async setItem(key: string, value: string): Promise<void> {
      map.set(key, value);
    },
  };
}

describe('Workspace local, CRUD de projetos/decks e persistência (Spec 04 / ADR-002)', () => {
  it('grava default_layout no frontmatter ao criar deck e recarrega integralmente', async () => {
    const adapter = createMemoryAdapter();
    let ws = createDefaultWorkspaceSnapshot();

    ws = createProjectFolder(ws, 'Projeto Demo', 'painel_ia.mdl');
    const createdFolder = ws.deckFolders.find((f) => f.name === 'projeto-demo');
    expect(createdFolder).toBeDefined();
    if (!createdFolder) {
      return;
    }

    ws = createDeckInFolder(
      ws,
      createdFolder.id,
      'minha-apresentacao',
      'Minha Apresentação',
      'diagrama.mdl',
    );
    expect(ws.selectedDeck).toBe('projeto-demo/minha-apresentacao.mdx');

    await saveWorkspace(ws, adapter);
    const reloaded = await loadWorkspace(adapter);

    const mdx = reloaded.deckSources['projeto-demo/minha-apresentacao.mdx'] ?? '';
    const compiled = compileDeck(mdx);
    expect(compiled.diagnostics).toEqual([]);
    expect(compiled.meta.defaultLayout).toBe('diagrama.mdl');
    expect(compiled.slides[0]?.layoutRef).toBe('diagrama.mdl');
    expect(compiled.slides[0]?.layoutSource).toBe('deck_default');
  });

  it('atualiza default_layout preservando conteúdo em decks com e sem frontmatter', () => {
    const withFm = `---\ntitle: Teste\ndefault_layout: capa.mdl\n---\n\n:: t\n# Olá`;
    const updated = setDeckDefaultLayout(withFm, 'duas-colunas.mdl');
    expect(compileDeck(updated).meta.defaultLayout).toBe('duas-colunas.mdl');
    expect(updated).toContain('# Olá');

    const legacy = `# Slide Legado\n\nTexto preservado.`;
    const upgraded = setDeckDefaultLayout(legacy, 'painel_ia.mdl');
    expect(compileDeck(upgraded).meta.defaultLayout).toBe('painel_ia.mdl');
    expect(upgraded).toContain('Texto preservado.');
  });

  it('cria layout customizado válido, importa pasta local e exclui deck com segurança', () => {
    let ws = createDefaultWorkspaceSnapshot();
    ws = createCustomLayout(ws, 'meu-grid');
    expect(ws.selectedLayout).toBe('meu-grid.mdl');
    expect(parseLsd(ws.layoutSources['meu-grid.mdl'] ?? '', 'meu-grid.mdl').diagnostics).toEqual(
      [],
    );

    ws = importExternalFolder(
      ws,
      'Pasta Externa',
      { 'intro.mdx': '# Importado' },
      { 'extra.mdl': '[ a | b ]' },
    );
    expect(ws.deckSources['pasta-externa/intro.mdx']).toBe('# Importado');
    expect(ws.layoutSources['extra.mdl']).toBe('[ a | b ]');

    ws = deleteDeck(ws, 'pasta-externa/intro.mdx');
    expect(ws.deckSources['pasta-externa/intro.mdx']).toBeUndefined();
  });

  it('recupera defaults limpos quando o armazenamento contém JSON corrompido', async () => {
    const adapter = createMemoryAdapter();
    await adapter.setItem('workspace-v1', '{json-invalido');
    const ws = await loadWorkspace(adapter);
    expect(ws.schemaVersion).toBe(1);
    expect(Object.keys(ws.deckSources).length).toBeGreaterThan(0);
  });
});

describe('Atualização da biblioteca editorial', () => {
  it('instala os roteiros uma vez e conserva edições, exclusões e a seleção', async () => {
    const adapter = createMemoryAdapter();
    const current = createDefaultWorkspaceSnapshot();
    const key = 'modelos-prontos/relato-executivo.mdx';
    const deleted = 'modelos-prontos/revisao-orcamentaria.mdx';
    const legacy = {
      ...current, catalogVersion: undefined,
      layoutSources: { 'decisao.mdl': '[ custom ]' },
      layoutFolders: current.layoutFolders.map((folder) => ({
        ...folder, files: folder.id === 'layouts-projeto' ? ['decisao.mdl'] : [],
      })),
      deckSources: { [key]: '# Edição local' },
      deckFolders: current.deckFolders.map((folder) => ({ ...folder, files: [] })),
      selectedDeck: key,
    };
    await adapter.setItem('workspace-v1', JSON.stringify(legacy));
    const loaded = await loadWorkspace(adapter);
    expect(loaded.selectedDeck).toBe(key);
    expect(loaded.layoutFolders.flatMap((folder) => folder.files).filter((n) => n === 'decisao.mdl')).toHaveLength(1);
    expect(loaded.layoutSources['decisao.mdl']).toBe('[ custom ]');
    expect(loaded.deckSources[key]).toBe('# Edição local');
    expect(loaded.deckSources[deleted]).toBeTruthy();
    const folder = loaded.deckFolders.find((f) => f.id === 'proj-templates');
    expect(folder?.files).toContain('revisao-orcamentaria.mdx');
    expect(folder?.files).not.toContain('pitch-clean.mdx');
    await saveWorkspace(deleteDeck(loaded, deleted), adapter);
    expect((await loadWorkspace(adapter)).deckSources[deleted]).toBeUndefined();
  });

  it('consolida pastas antigas na única biblioteca Layouts SimpleDeck, remove variantes azul_* e migra decks para palette: azul-camadas', async () => {
    const adapter = createMemoryAdapter();
    const base = createDefaultWorkspaceSnapshot();
    const blueDeckMdx = [
      '---',
      'title: Deck Azul Legado',
      'default_layout: azul_duas-colunas.mdl',
      'theme: dark',
      '---',
      ':: layout azul_capa.mdl',
      ':: t',
      '# Capa Azul',
      ':: s',
      'Subtítulo',
      '---',
      ':: layout azul_painel.mdl',
      ':: t',
      '# Painel',
      ':: a',
      'Texto',
      ':: b',
      'Destaque',
    ].join('\n');

    const legacyV1 = {
      ...base,
      catalogVersion: 1 as const,
      layoutFolders: [
        { id: 'layouts-padrao', name: 'layouts-padrao', pinned: true, expanded: true, files: ['capa.mdl', 'painel_ia.mdl'] },
        {
          id: 'layouts-projeto',
          name: 'layouts-projeto',
          expanded: true,
          files: ['azul_capa.mdl', 'azul_painel.mdl', 'azul_duas-colunas.mdl', 'meu-grid-unico.mdl'],
        },
      ],
      layoutSources: {
        ...base.layoutSources,
        'azul_capa.mdl': '[ t ]\n[ s ]\ndefault.bgcolor="#0a1a33"',
        'azul_painel.mdl': '[ t | t ]\n[ a | b ]\ndefault.bgcolor="#0f2547"',
        'azul_duas-colunas.mdl': '[ t | t ]\n[ a | b ]\ndefault.bgcolor="#0f2547"',
        'meu-grid-unico.mdl': '[ t | t ]\n[ x | y ]',
      },
      deckSources: {
        ...base.deckSources,
        'apresentacao-exemplo/visao-geral.mdx': blueDeckMdx,
      },
      selectedLayout: 'azul_capa.mdl',
    };

    await adapter.setItem('workspace-v1', JSON.stringify(legacyV1));
    const loaded = await loadWorkspace(adapter);

    expect(loaded.catalogVersion).toBe(3);
    expect(loaded.layoutFolders[0]?.id).toBe(LAYOUT_LIBRARY_FOLDER_ID);
    expect(loaded.layoutFolders[0]?.name).toBe(LAYOUT_LIBRARY_FOLDER_NAME);

    // Variantes redundantes de cor removidas; layout customizado genuíno preservado em pasta própria fora de Layouts SimpleDecks
    expect(loaded.layoutSources['azul_capa.mdl']).toBeUndefined();
    expect(loaded.layoutSources['azul_painel.mdl']).toBeUndefined();
    expect(loaded.layoutSources['azul_duas-colunas.mdl']).toBeUndefined();
    expect(loaded.layoutSources['meu-grid-unico.mdl']).toBe('[ t | t ]\n[ x | y ]');
    expect(loaded.layoutFolders[0]?.files).not.toContain('meu-grid-unico.mdl');
    expect(loaded.layoutFolders[0]?.files).not.toContain('azul_capa.mdl');
    const customFolder = loaded.layoutFolders.find((f) => f.files.includes('meu-grid-unico.mdl'));
    expect(customFolder).toBeDefined();
    expect(customFolder?.id).not.toBe(LAYOUT_LIBRARY_FOLDER_ID);
    expect(loaded.selectedLayout).toBe('capa.mdl');

    // Deck migrado para layouts estruturais canônicos + palette: azul-camadas
    const migratedMdx = loaded.deckSources['apresentacao-exemplo/visao-geral.mdx'] ?? '';
    const compiled = compileDeck(migratedMdx);
    expect(compiled.meta.palette).toBe('azul-camadas');
    expect(compiled.meta.defaultLayout).toBe('duas-colunas.mdl');
    expect(compiled.slides[0]?.layoutRef).toBe('capa.mdl');
    expect(compiled.slides[1]?.layoutRef).toBe('painel_ia.mdl');
    expect(compiled.diagnostics).toEqual([]);

    // Exclusão protege built-ins e permite remover customizados
    const afterTryBuiltin = deleteCustomLayout(loaded, 'capa.mdl');
    expect(afterTryBuiltin.layoutSources['capa.mdl']).toBeDefined();
    const afterDeleteCustom = deleteCustomLayout(loaded, 'meu-grid-unico.mdl');
    expect(afterDeleteCustom.layoutSources['meu-grid-unico.mdl']).toBeUndefined();
  });

  it('separa layouts por projeto mantendo Layouts SimpleDecks no topo, filtra seletor por pasta e suporta criar pasta com esquema próprio ou clonado', async () => {
    const adapter = createMemoryAdapter();
    let ws = createDefaultWorkspaceSnapshot();

    // 1. Cria apresentação em nova pasta com esquema próprio de layouts
    const projA = createDeckWithProjectOptions(ws, {
      folderMode: 'new',
      newFolderName: 'Cliente Alpha',
      layoutScheme: 'own',
      rawFileName: 'kickoff',
      title: 'Kickoff Alpha',
      defaultLayout: '',
    });
    ws = projA.snapshot;
    expect(projA.folderName).toBe('cliente-alpha');
    expect(projA.createdLayouts.length).toBeGreaterThanOrEqual(4);
    expect(ws.layoutFolders[0]?.id).toBe(LAYOUT_LIBRARY_FOLDER_ID);
    expect(ws.layoutFolders[0]?.name).toBe('Layouts SimpleDecks');

    const alphaLayoutFolder = ws.layoutFolders.find((f) => f.name === 'cliente-alpha');
    expect(alphaLayoutFolder).toBeDefined();
    expect(alphaLayoutFolder?.files).toContain('cliente-alpha-capa.mdl');
    expect(ws.layoutFolders[0]?.files).not.toContain('cliente-alpha-capa.mdl');

    // 2. Cria segunda pasta clonando os layouts do Cliente Alpha como modelo
    const projB = createDeckWithProjectOptions(ws, {
      folderMode: 'new',
      newFolderName: 'Cliente Beta',
      layoutScheme: 'clone-folder',
      sourceLayoutFolderId: alphaLayoutFolder!.id,
      rawFileName: 'proposta',
      title: 'Proposta Beta',
      defaultLayout: '',
    });
    ws = projB.snapshot;
    expect(projB.folderName).toBe('cliente-beta');
    expect(projB.createdLayouts).toContain('cliente-beta-capa.mdl');

    // 3. Cria terceira pasta usando apenas os layouts padrão (sem pasta de layouts própria)
    const projC = createDeckWithProjectOptions(ws, {
      folderMode: 'new',
      newFolderName: 'Notas Internas',
      layoutScheme: 'default',
      rawFileName: 'reuniao',
      title: 'Reunião',
      defaultLayout: 'titulo-conteudo.mdl',
    });
    ws = projC.snapshot;
    expect(ws.layoutFolders.some((f) => f.name === 'notas-internas')).toBe(false);

    // 4. Escopo de layouts abaixo da apresentação: só padrão + pasta do próprio projeto
    const scopedAlpha = getScopedLayoutsForDeck(ws, 'cliente-alpha/kickoff.mdx');
    expect(scopedAlpha.projectFolderName).toBe('cliente-alpha');
    expect(scopedAlpha.defaultLayouts).toContain('capa.mdl');
    expect(scopedAlpha.projectLayouts).toContain('cliente-alpha-capa.mdl');
    expect(scopedAlpha.allAllowed).not.toContain('cliente-beta-capa.mdl');

    const scopedBeta = getScopedLayoutsForDeck(ws, 'cliente-beta/proposta.mdx');
    expect(scopedBeta.projectLayouts).toContain('cliente-beta-capa.mdl');
    expect(scopedBeta.allAllowed).not.toContain('cliente-alpha-capa.mdl');

    const scopedC = getScopedLayoutsForDeck(ws, 'notas-internas/reuniao.mdx');
    expect(scopedC.projectLayouts).toEqual([]);
    expect(scopedC.allAllowed).toEqual(scopedC.defaultLayouts);

    // 5. Renomear pasta de apresentações mantém a pasta de layouts vinculada sincronizada
    const renamed = renameDeckFolder(ws, projA.folderId, 'cliente-alpha-v2');
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      ws = renamed.snapshot;
      expect(ws.layoutFolders.some((f) => f.name === 'cliente-alpha-v2')).toBe(true);
      const scopedRenamed = getScopedLayoutsForDeck(ws, 'cliente-alpha-v2/kickoff.mdx');
      expect(scopedRenamed.projectLayouts).toContain('cliente-alpha-capa.mdl');
    }

    // 6. Migração de workspace v2 (tudo misturado em Layouts SimpleDeck) separa por projeto automaticamente
    const legacyV2 = {
      ...createDefaultWorkspaceSnapshot(),
      catalogVersion: 2 as const,
      layoutFolders: [
        {
          id: LAYOUT_LIBRARY_FOLDER_ID,
          name: 'Layouts SimpleDeck',
          pinned: true,
          expanded: true,
          files: [...Object.keys(createDefaultWorkspaceSnapshot().layoutSources), 'custom-demo.mdl'],
        },
      ],
      layoutSources: {
        ...createDefaultWorkspaceSnapshot().layoutSources,
        'custom-demo.mdl': '[ t ]\n[ a ]',
      },
      deckSources: {
        ...createDefaultWorkspaceSnapshot().deckSources,
        'apresentacao-exemplo/visao-geral.mdx':
          '---\ntitle: Demo\ndefault_layout: custom-demo.mdl\n---\n:: t\n# Oi',
      },
    };
    await adapter.setItem('workspace-v1', JSON.stringify(legacyV2));
    const migratedV3 = await loadWorkspace(adapter);
    expect(migratedV3.catalogVersion).toBe(3);
    expect(migratedV3.layoutFolders[0]?.name).toBe('Layouts SimpleDecks');
    expect(migratedV3.layoutFolders[0]?.files).not.toContain('custom-demo.mdl');
    const demoLayoutFolder = migratedV3.layoutFolders.find((f) => f.name === 'apresentacao-exemplo');
    expect(demoLayoutFolder?.files).toContain('custom-demo.mdl');
  });

  it('move apresentações e pastas para a lixeira, restaura integralmente e elimina definitivamente', async () => {
    const adapter = createMemoryAdapter();
    let ws = createDefaultWorkspaceSnapshot();
    ws = createProjectFolder(ws, 'Cliente Alpha', 'capa.mdl');
    const alphaFolder = ws.deckFolders.find((f) => f.name === 'cliente-alpha')!;
    ws = createDeckInFolder(ws, alphaFolder.id, 'proposta-q1', 'Proposta Q1', 'painel_ia.mdl');

    const deckKey = 'cliente-alpha/proposta-q1.mdx';
    const originalDeckContent = ws.deckSources[deckKey]!;

    // 1. Move um deck para a lixeira e persiste
    ws = moveDeckToTrash(ws, deckKey);
    expect(ws.deckSources[deckKey]).toBeUndefined();
    expect(ws.trash).toHaveLength(1);
    const trashedDeckId = ws.trash![0]!.id;

    // 2. Move a pasta inteira para a lixeira
    ws = moveFolderToTrash(ws, alphaFolder.id);
    expect(ws.deckFolders.some((f) => f.id === alphaFolder.id)).toBe(false);
    expect(ws.deckSources['cliente-alpha/slide-inicial.mdx']).toBeUndefined();
    expect(ws.trash).toHaveLength(2);
    const trashedFolderId = ws.trash![0]!.id;

    // Persiste e recarrega do storage
    await saveWorkspace(ws, adapter);
    let reloaded = await loadWorkspace(adapter);
    expect(reloaded.trash).toHaveLength(2);

    // 3. Restaura o deck (mesmo com a pasta original na lixeira, recria a pasta!)
    reloaded = restoreFromTrash(reloaded, trashedDeckId);
    expect(reloaded.deckSources[deckKey]).toBe(originalDeckContent);
    expect(reloaded.trash).toHaveLength(1);

    // 4. Restaura a pasta inteira (sem colidir com a pasta recriada)
    reloaded = restoreFromTrash(reloaded, trashedFolderId);
    expect(reloaded.trash).toHaveLength(0);
    expect(reloaded.deckFolders.some((f) => f.name === 'cliente-alpha-2')).toBe(true);
    expect(reloaded.deckSources['cliente-alpha-2/slide-inicial.mdx']).toBeDefined();

    // 5. Exclui 2 itens para a lixeira, elimina 1 definitivamente e esvazia o restante
    reloaded = moveDeckToTrash(reloaded, deckKey);
    reloaded = moveDeckToTrash(reloaded, 'cliente-alpha-2/slide-inicial.mdx');
    expect(reloaded.trash).toHaveLength(2);

    reloaded = permanentlyDeleteFromTrash(reloaded, reloaded.trash![0]!.id);
    expect(reloaded.trash).toHaveLength(1);

    reloaded = emptyTrash(reloaded);
    expect(reloaded.trash).toHaveLength(0);
  });

  it('renomeia apresentações e layouts varrendo referências (com atualização, sem atualização e com reversão/persistência)', async () => {
    const adapter = createMemoryAdapter();
    let ws = createDefaultWorkspaceSnapshot();

    // 1. Renomeia uma apresentação preservando conteúdo e impedindo duplicidade
    const renamedDeck = renameDeck(ws, 'apresentacao-exemplo/visao-geral.mdx', 'abertura-executiva');
    expect(renamedDeck.ok).toBe(true);
    if (!renamedDeck.ok) {
      return;
    }
    ws = renamedDeck.snapshot;
    expect(ws.selectedDeck).toBe('apresentacao-exemplo/abertura-executiva.mdx');
    expect(ws.deckSources['apresentacao-exemplo/visao-geral.mdx']).toBeUndefined();

    const dupDeck = renameDeck(ws, 'apresentacao-exemplo/abertura-executiva.mdx', 'arquitetura-sdd');
    expect(dupDeck).toEqual({ ok: false, reason: 'DUPLICATE' });

    // 2. Varre toda a biblioteca buscando referências de `painel_ia.mdl` (ignorando cercas de código)
    const impactsBefore = findDecksReferencingLayout(ws, 'painel_ia.mdl');
    expect(impactsBefore.length).toBeGreaterThan(0);

    // 3. Renomeia layout SEM atualizar referências (simula recusa do usuário)
    const beforeBroken = ws;
    const brokenRename = renameLayout(ws, 'painel_ia.mdl', 'painel-destaque', {
      updateReferences: false,
    });
    expect(brokenRename.ok).toBe(true);
    if (!brokenRename.ok) {
      return;
    }
    expect(brokenRename.updatedDeckCount).toBe(0);
    // Ainda há decks procurando o nome antigo!
    expect(findDecksReferencingLayout(brokenRename.snapshot, 'painel_ia.mdl').length).toBe(
      impactsBefore.length,
    );

    // 4. Consertando depois via updateLayoutReferencesInDecks (botão "Atualizar apresentações para o novo nome")
    const fixedAfter = updateLayoutReferencesInDecks(
      brokenRename.snapshot,
      'painel_ia.mdl',
      brokenRename.newName,
    );
    expect(fixedAfter.updatedDeckCount).toBe(impactsBefore.length);
    expect(findDecksReferencingLayout(fixedAfter.snapshot, 'painel_ia.mdl')).toHaveLength(0);
    expect(findDecksReferencingLayout(fixedAfter.snapshot, 'painel-destaque.mdl').length).toBe(
      impactsBefore.length,
    );

    // 5. Reversão imediata ao snapshot anterior + renomeação direta com updateReferences: true + persistência sem ressuscitar o nome antigo
    const safeRename = renameLayout(beforeBroken, 'painel_ia.mdl', 'painel-editorial', {
      updateReferences: true,
    });
    expect(safeRename.ok).toBe(true);
    if (!safeRename.ok) {
      return;
    }
    expect(safeRename.updatedDeckCount).toBe(impactsBefore.length);
    await saveWorkspace(safeRename.snapshot, adapter);
    const reloaded = await loadWorkspace(adapter);
    expect(reloaded.layoutSources['painel-editorial.mdl']).toBeDefined();
    expect(reloaded.layoutSources['painel_ia.mdl']).toBeUndefined();
    expect(findDecksReferencingLayout(reloaded, 'painel_ia.mdl')).toHaveLength(0);

    // 6. Mover layout customizado em uso para a lixeira e restaurar integralmente
    const inUse = findDecksReferencingLayout(reloaded, 'painel-editorial.mdl');
    expect(inUse.length).toBeGreaterThan(0);

    const trashedLayoutWs = moveLayoutToTrash(reloaded, 'painel-editorial.mdl');
    expect(trashedLayoutWs.layoutSources['painel-editorial.mdl']).toBeUndefined();
    expect(trashedLayoutWs.trash?.[0]?.kind).toBe('layout');

    const restoredLayoutWs = restoreFromTrash(trashedLayoutWs, trashedLayoutWs.trash![0]!.id);
    expect(restoredLayoutWs.layoutSources['painel-editorial.mdl']).toBeDefined();
    expect(restoredLayoutWs.layoutFolders[0]?.files).toContain('painel-editorial.mdl');
    expect(restoredLayoutWs.trash).toHaveLength(0);

    // 7. Paridade de pastas de layouts: criar, renomear, mover para lixeira e restaurar pasta de layouts + renomear pasta de decks
    let parityWs = createLayoutFolder(restoredLayoutWs, 'Layouts Executivos');
    const execFolder = parityWs.layoutFolders.find((f) => f.name === 'Layouts Executivos')!;
    parityWs = createCustomLayout(parityWs, 'board-resumo', '[ t ]\n[ a ]', execFolder.id);
    expect(parityWs.layoutFolders.find((f) => f.id === execFolder.id)?.files).toContain(
      'board-resumo.mdl',
    );

    const renamedLayoutFolder = renameLayoutFolder(parityWs, execFolder.id, 'Layouts Diretoria');
    expect(renamedLayoutFolder.ok).toBe(true);
    if (!renamedLayoutFolder.ok) {
      return;
    }
    parityWs = renamedLayoutFolder.snapshot;
    expect(parityWs.layoutFolders.some((f) => f.name === 'Layouts Diretoria')).toBe(true);

    const trashedLayoutFolder = moveLayoutFolderToTrash(parityWs, execFolder.id);
    expect(trashedLayoutFolder.layoutSources['board-resumo.mdl']).toBeUndefined();
    expect(trashedLayoutFolder.trash?.[0]?.kind).toBe('layout-folder');

    const restoredFolderWs = restoreFromTrash(
      trashedLayoutFolder,
      trashedLayoutFolder.trash![0]!.id,
    );
    expect(restoredFolderWs.layoutSources['board-resumo.mdl']).toBe('[ t ]\n[ a ]');
    expect(restoredFolderWs.layoutFolders.some((f) => f.name === 'Layouts Diretoria')).toBe(true);

    const demoFolder = restoredFolderWs.deckFolders.find((f) => f.name === 'apresentacao-exemplo')!;
    const renamedDeckFolder = renameDeckFolder(restoredFolderWs, demoFolder.id, 'meus-exemplos');
    expect(renamedDeckFolder.ok).toBe(true);
    if (renamedDeckFolder.ok) {
      expect(renamedDeckFolder.snapshot.deckSources['meus-exemplos/abertura-executiva.mdx']).toBeDefined();
    }
  });

  it('lista pastas importáveis de outros projetos e personaliza layouts padrão no projeto atual', () => {
    let ws = createDefaultWorkspaceSnapshot();

    // Cria Projeto A com esquema próprio e Projeto B usando apenas padrões
    const projA = createDeckWithProjectOptions(ws, {
      folderMode: 'new',
      newFolderName: 'projeto-a',
      layoutScheme: 'own',
      rawFileName: 'deck-a',
      title: 'Deck A',
      defaultLayout: '',
    });
    ws = projA.snapshot;

    const projB = createDeckWithProjectOptions(ws, {
      folderMode: 'new',
      newFolderName: 'projeto-b',
      layoutScheme: 'default',
      rawFileName: 'deck-b',
      title: 'Deck B',
      defaultLayout: 'capa.mdl',
    });
    ws = projB.snapshot;

    expect(isBuiltinLayout('capa.mdl')).toBe(true);
    expect(isBuiltinLayout('projeto-a-capa.mdl')).toBe(false);

    // No contexto do projeto-b, apenas projeto-a aparece como fonte importável (nunca Layouts SimpleDecks nem o próprio projeto)
    const importableForB = getImportableLayoutFoldersForProject(ws, 'projeto-b');
    expect(importableForB.map((f) => f.name)).toEqual(['projeto-a']);

    // No contexto do projeto-a, ele próprio é excluído da lista de importação
    const importableForA = getImportableLayoutFoldersForProject(ws, 'projeto-a');
    expect(importableForA).toHaveLength(0);

    // Personalizar um layout padrão (capa.mdl) no projeto-b cria cópia editável sem alterar o default
    const customized = customizeBuiltinLayoutForProject(ws, 'capa.mdl', 'projeto-b');
    expect(customized.createdLayoutName).toBe('projeto-b-capa.mdl');
    expect(customized.snapshot.selectedLayout).toBe('projeto-b-capa.mdl');
    expect(customized.snapshot.layoutSources['capa.mdl']).toBe(ws.layoutSources['capa.mdl']);
    const scopedB = getScopedLayoutsForDeck(customized.snapshot, 'projeto-b/deck-b.mdx');
    expect(scopedB.projectLayouts).toContain('projeto-b-capa.mdl');
    expect(scopedB.defaultLayouts).toContain('capa.mdl');
  });

  it('cria pasta vazia e migra .mdx para pasta existente ou nova levando layouts exclusivos (movendo) e compartilhados (clonando)', () => {
    let ws = createDefaultWorkspaceSnapshot();

    // 1. Cria pasta vazia e valida erros de nome vazio/duplicado
    const emptyErr = createEmptyProjectFolder(ws, '   ');
    expect(emptyErr.ok).toBe(false);
    if (!emptyErr.ok) {
      expect(emptyErr.reason).toBe('EMPTY_NAME');
    }

    const emptyDestino = createEmptyProjectFolder(ws, 'Destino Existente');
    expect(emptyDestino.ok).toBe(true);
    if (!emptyDestino.ok) {
      throw new Error('Esperava sucesso ao criar pasta vazia');
    }
    expect(emptyDestino.folder.name).toBe('destino-existente');
    expect(emptyDestino.folder.files).toEqual([]);
    ws = emptyDestino.snapshot;

    const dupFolder = createEmptyProjectFolder(ws, 'Destino Existente');
    expect(dupFolder.ok).toBe(false);
    if (!dupFolder.ok) {
      expect(dupFolder.reason).toBe('DUPLICATE');
    }

    // 2. Cria pasta origem com dois layouts customizados (um exclusivo e um compartilhado entre 2 decks)
    const origem = createEmptyProjectFolder(ws, 'origem');
    if (!origem.ok) {
      throw new Error('Falha ao criar pasta origem');
    }
    ws = origem.snapshot;

    const origemLayouts = ensureProjectLayoutFolder(ws, 'origem');
    ws = origemLayouts.snapshot;

    ws = createCustomLayout(ws, 'origem-exclusivo.mdl', '[ t ]\n[ a ]\n', origemLayouts.folderId);
    ws = createCustomLayout(
      ws,
      'origem-compartilhado.mdl',
      '[ t | t ]\n[ a | b ]\n',
      origemLayouts.folderId,
    );

    const mdxMigrado = [
      '---',
      'title: Deck Migrado',
      'default_layout: "origem-compartilhado.mdl"',
      '---',
      '',
      ':: layout capa.mdl',
      ':: t',
      '# Capa Builtin',
      '',
      '---',
      '',
      ':: layout origem-exclusivo.mdl',
      ':: t',
      '# Slide Exclusivo',
      '',
      '```md',
      ':: layout falso-dentro-de-cerca.mdl',
      '```',
    ].join('\n');

    const mdxIrmao = [
      '---',
      'title: Deck Irmão',
      'default_layout: origem-compartilhado.mdl',
      '---',
      '',
      ':: t',
      '# Usa o compartilhado',
    ].join('\n');

    ws = {
      ...ws,
      deckFolders: ws.deckFolders.map((f) =>
        f.name === 'origem' ? { ...f, files: ['migrado.mdx', 'irmao.mdx'] } : f,
      ),
      deckSources: {
        ...ws.deckSources,
        'origem/migrado.mdx': mdxMigrado,
        'origem/irmao.mdx': mdxIrmao,
      },
      selectedDeck: 'origem/migrado.mdx',
    };

    expect(extractReferencedLayoutsFromMdx(mdxMigrado)).toEqual([
      'origem-compartilhado.mdl',
      'capa.mdl',
      'origem-exclusivo.mdl',
    ]);

    const plan = inspectDeckMigrationLayouts(ws, 'origem/migrado.mdx', 'destino-existente');
    expect(plan.movedLayouts).toEqual(['origem-exclusivo.mdl']);
    expect(plan.clonedLayouts).toEqual(['origem-compartilhado.mdl']);
    expect(plan.builtinLayouts).toEqual(['capa.mdl']);

    // 3. Migra para pasta existente
    const moved = moveDeckToFolder(ws, {
      deckKey: 'origem/migrado.mdx',
      destinationMode: 'existing',
      existingFolderId: emptyDestino.folder.id,
    });
    expect(moved.ok).toBe(true);
    if (!moved.ok) {
      throw new Error('Esperava sucesso na migração');
    }

    expect(moved.newDeckKey).toBe('destino-existente/migrado.mdx');
    expect(moved.snapshot.selectedDeck).toBe('destino-existente/migrado.mdx');
    expect(moved.movedLayouts).toEqual(['origem-exclusivo.mdl']);
    expect(moved.clonedLayouts).toEqual([
      { from: 'origem-compartilhado.mdl', to: 'destino-existente-compartilhado.mdl' },
    ]);

    // Deck saiu de origem e entrou em destino-existente
    expect('origem/migrado.mdx' in moved.snapshot.deckSources).toBe(false);
    expect('destino-existente/migrado.mdx' in moved.snapshot.deckSources).toBe(true);

    // Referência ao compartilhado foi reescrita no .mdx migrado, mas preservada no irmao.mdx
    expect(moved.snapshot.deckSources['destino-existente/migrado.mdx']).toContain(
      'default_layout: "destino-existente-compartilhado.mdl"',
    );
    expect(moved.snapshot.deckSources['destino-existente/migrado.mdx']).toContain(
      ':: layout origem-exclusivo.mdl',
    );
    expect(moved.snapshot.deckSources['origem/irmao.mdx']).toContain(
      'default_layout: origem-compartilhado.mdl',
    );

    // Layout exclusivo foi movido para pasta irmã do destino; compartilhado ficou na origem + clone no destino
    const scopedOrigem = getScopedLayoutsForDeck(moved.snapshot, 'origem/irmao.mdx');
    expect(scopedOrigem.projectLayouts).toEqual(['origem-compartilhado.mdl']);

    const scopedDestino = getScopedLayoutsForDeck(
      moved.snapshot,
      'destino-existente/migrado.mdx',
    );
    expect(scopedDestino.projectLayouts).toEqual([
      'origem-exclusivo.mdl',
      'destino-existente-compartilhado.mdl',
    ]);

    // 4. Migra agora criando uma nova pasta no ato e valida bloqueio de mesma pasta
    const sameErr = moveDeckToFolder(moved.snapshot, {
      deckKey: 'destino-existente/migrado.mdx',
      destinationMode: 'existing',
      existingFolderId: emptyDestino.folder.id,
    });
    expect(sameErr.ok).toBe(false);
    if (!sameErr.ok) {
      expect(sameErr.reason).toBe('SAME_FOLDER');
    }

    const movedToNew = moveDeckToFolder(moved.snapshot, {
      deckKey: 'destino-existente/migrado.mdx',
      destinationMode: 'new',
      newFolderName: 'Projeto Final',
    });
    expect(movedToNew.ok).toBe(true);
    if (!movedToNew.ok) {
      throw new Error('Esperava sucesso ao migrar para nova pasta');
    }
    expect(movedToNew.targetFolderName).toBe('projeto-final');
    expect(movedToNew.newDeckKey).toBe('projeto-final/migrado.mdx');
    // Agora ambos os layouts são exclusivos desse deck -> ambos movidos para projeto-final
    expect(movedToNew.movedLayouts).toEqual([
      'destino-existente-compartilhado.mdl',
      'origem-exclusivo.mdl',
    ]);
    expect(movedToNew.clonedLayouts).toEqual([]);
  });
});
