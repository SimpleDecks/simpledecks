export type Locale = 'pt' | 'en';

export interface Messages {
  readonly modeLocal: string;
  readonly modeOnlineDemo: string;
  readonly menuFileLabel: string;
  readonly menuGroupDecks: string;
  readonly menuGroupLayouts: string;
  readonly menuNewDeck: string;
  readonly menuOpenDeckFile: string;
  readonly menuOpenLocalFolder: string;
  readonly menuNewLayout: string;
  readonly menuOpenLayoutFile: string;
  readonly menuGroupWorkspace: string;
  readonly menuSetWorkspaceDir: string;
  readonly workspaceModalTitle: string;
  readonly workspaceModalDesc: string;
  readonly workspaceCurrentLabel: string;
  readonly workspaceNewPathLabel: string;
  readonly workspaceCopyCurrentLabel: string;
  readonly workspaceSaveBtn: string;
  readonly workspaceSwitchedToast: string;
  readonly workspaceSwitchedCopiedToast: string;
  readonly collapseEditor: string;
  readonly expandEditor: string;
  readonly resizeEditorLabel: string;
  readonly phaseBadge: string;
  readonly newProject: string;
  readonly newDeck: string;
  readonly editor: string;
  readonly slideLayout: string;
  readonly deckPalette: string;
  readonly paletteFromLayout: string;
  readonly adaptOrphanBlocks: string;
  readonly fitSlideBtn: string;
  readonly fitSlideOfflineToast: string;
  readonly insertImageBtn: string;
  readonly insertImageToast: string;
  readonly insertImageErrorToast: string;
  readonly layoutAppliedToast: string;
  readonly paletteAppliedToast: string;
  readonly addDeck: string;
  readonly appVersion: string;
  readonly aiWorkingStatus: string;
  readonly aiThinkingLabel: string;
  readonly defaultLayout: string;
  readonly exportLabel: string;
  readonly importLabel: string;
  readonly presentF5: string;
  readonly tabDecks: string;
  readonly tabDeckEditor: string;
  readonly tabLayouts: string;
  readonly tabLayoutEditor: string;
  readonly collapseLayoutsPanel: string;
  readonly expandLayoutsPanel: string;
  readonly resizeLayoutsPanelLabel: string;
  readonly importLayoutsFromProjectBtn: string;
  readonly importLayoutsModalTitle: string;
  readonly importLayoutsSourceProjectLabel: string;
  readonly importLayoutsScopeLabel: string;
  readonly importLayoutsScopeAll: string;
  readonly importLayoutsScopeSingle: string;
  readonly importLayoutsSelectSingleLabel: string;
  readonly importLayoutsEmptyHint: string;
  readonly importLayoutsConfirmBtn: string;
  readonly importLayoutsSuccessToast: string;
  readonly projectLayoutsEmptyHint: string;
  readonly builtinLayoutReadOnlyNotice: string;
  readonly customizeLayoutInProjectBtn: string;
  readonly customizedLayoutToast: string;
  readonly applyLayoutToSlideBtn: string;
  readonly layoutPreviewInUse: string;
  readonly layoutPreviewEditBtn: string;
  readonly layoutPreviewCustomizeBtn: string;
  readonly layoutPreviewBlocksLabel: string;
  readonly defaultTag: string;
  readonly sourceSyncNotDeclaredHint: string;
  readonly collapseSidebar: string;
  readonly expandSidebar: string;
  readonly decksExplorerTitle: string;
  readonly layoutsExplorerTitle: string;
  readonly addFolder: string;
  readonly addFolderTooltip: string;
  readonly addDeckTooltip: string;
  readonly addLayout: string;
  readonly addLayoutTooltip: string;
  readonly addLayoutFolderTooltip: string;
  readonly newLayoutFolderModalTitle: string;
  readonly renameFolderModalTitle: string;
  readonly renameFolderSuccessToast: string;
  readonly confirmDeleteLayoutFolderBody: string;
  readonly confirmDeleteLayoutFolderInUseBody: string;
  readonly trashLabel: string;
  readonly trashModalTitle: string;
  readonly trashEmpty: string;
  readonly trashRestore: string;
  readonly trashDeleteForever: string;
  readonly trashEmptyAll: string;
  readonly trashMovedToast: string;
  readonly trashRestoredToast: string;
  readonly trashDeletedForeverToast: string;
  readonly confirmDeleteTitle: string;
  readonly confirmMoveToTrash: string;
  readonly confirmDeleteFolderBody: string;
  readonly confirmDeleteDeckBody: string;
  readonly confirmDeleteLayoutBody: string;
  readonly confirmDeleteLayoutInUseTitle: string;
  readonly confirmDeleteLayoutInUseBody: string;
  readonly confirmDeleteLayoutAnywayBtn: string;
  readonly confirmPermanentDeleteBody: string;
  readonly confirmEmptyTrashBody: string;
  readonly renameAction: string;
  readonly renameDeckModalTitle: string;
  readonly renameLayoutModalTitle: string;
  readonly newNameLabel: string;
  readonly renameConfirmBtn: string;
  readonly renameDuplicateError: string;
  readonly renameDeckSuccessToast: string;
  readonly renameLayoutSuccessToast: string;
  readonly renameLayoutRefsTitle: string;
  readonly renameLayoutRefsBody: string;
  readonly renameLayoutUpdateAllBtn: string;
  readonly renameLayoutSkipUpdateBtn: string;
  readonly renameLayoutWarnTitle: string;
  readonly renameLayoutWarnBody: string;
  readonly renameLayoutBackAndUpdateBtn: string;
  readonly renameLayoutGiveUpBtn: string;
  readonly renameLayoutProceedBrokenBtn: string;
  readonly renameLayoutRevertTitle: string;
  readonly renameLayoutRevertBody: string;
  readonly renameLayoutRevertNowBtn: string;
  readonly renameLayoutFixNowBtn: string;
  readonly renameLayoutKeepBrokenBtn: string;
  readonly renameLayoutRevertedToast: string;
  readonly pinnedTag: string;
  readonly docLinkLabel: string;
  readonly prevSlide: string;
  readonly nextSlide: string;
  readonly fullscreen: string;
  readonly emptyDeck: string;
  readonly aiPlaceholder: string;
  readonly aiSendTitle: string;
  readonly aiHelpTitle: string;
  readonly undo: string;
  readonly redo: string;
  readonly diagnosticsZero: string;
  readonly diagnosticsCount: string;
  readonly close: string;
  readonly cancel: string;
  readonly create: string;
  readonly save: string;
  readonly savedBadge: string;
  readonly saveShortcutTitle: string;
  readonly deleteLabel: string;
  readonly folderNameLabel: string;
  readonly deckTitleLabel: string;
  readonly fileNameLabel: string;
  readonly targetFolderLabel: string;
  readonly createNewFolderOption: string;
  readonly newFolderNameLabel: string;
  readonly layoutSchemeLabel: string;
  readonly layoutSchemeDefault: string;
  readonly layoutSchemeOwn: string;
  readonly layoutSchemeClone: string;
  readonly sourceLayoutFolderLabel: string;
  readonly layoutScopeProjectGroup: string;
  readonly initialLayoutLabel: string;
  readonly linkLocalFolder: string;
  readonly linkLocalFolderUnsupported: string;
  readonly newProjectModalTitle: string;
  readonly newDeckModalTitle: string;
  readonly newLayoutModalTitle: string;
  readonly docsModalTitle: string;
  readonly helpModalTitle: string;
  readonly editorMdxTitle: string;
  readonly editorMdlTitle: string;
  readonly resizeSidebarLabel: string;
  readonly savedLocally: string;
  readonly exportModalTitle: string;
  readonly importModalTitle: string;
  readonly exportPptxTitle: string;
  readonly exportPptxDesc: string;
  readonly exportPdfTitle: string;
  readonly exportPdfDesc: string;
  readonly exportZipTitle: string;
  readonly exportZipDesc: string;
  readonly importZipTitle: string;
  readonly importZipDesc: string;
  readonly importExternalDeckTitle: string;
  readonly importExternalDeckDesc: string;
  readonly importExternalDeckLocalOnly: string;
  readonly importExternalDeckPendingHeading: string;
  readonly exportingStatus: string;
  readonly exportSuccess: string;
  readonly importSuccess: string;
  readonly importSuccessWithAssets: string;
  readonly importAssetsWarning: string;
  readonly importError: string;
  readonly aiDrawerTitle: string;
  readonly aiClearChat: string;
  readonly aiNewConversation: string;
  readonly aiUploadExternalDeck: string;
  readonly aiUploadExternalDeckTooltip: string;
  readonly aiExternalDeckConvertBtn: string;
  readonly aiExternalDeckConvertAiBtn: string;
  readonly aiExternalDeckUploading: string;
  readonly aiExternalDeckReadyToast: string;
  readonly aiArchiveConversation: string;
  readonly aiConversationsLabel: string;
  readonly aiConversationUntitled: string;
  readonly aiStop: string;
  readonly aiModeLabel: string;
  readonly aiModeAuto: string;
  readonly aiModeExecutivo: string;
  readonly aiModeDidatico: string;
  readonly aiModeTecnico: string;
  readonly aiModePitch: string;
  readonly aiApplyProposal: string;
  readonly aiApplyLayout: string;
  readonly aiApplyAll: string;
  readonly aiDismiss: string;
  readonly aiDismissAll: string;
  readonly aiAppliedState: string;
  readonly aiDismissedState: string;
  readonly aiViewCode: string;
  readonly aiPendingBadge: string;
  readonly aiOpenConversation: string;
  readonly aiBatchAppliedToast: string;
  readonly aiSaveAsNewDeck: string;
  readonly aiAppliedToast: string;
  readonly aiProposalValid: string;
  readonly aiCheckpointTitle: string;
  readonly aiCheckpointAuthorize: string;
  readonly aiCheckpointStop: string;
  readonly aiCheckpointContinued: string;
  readonly aiCheckpointStopped: string;
  readonly aiCheckpointHighCostWarn: string;
  readonly aiDisabledHint: string;
  readonly menuNewFolder: string;
  readonly menuMoveDeck: string;
  readonly createStarterDeckOption: string;
  readonly folderCreatedToast: string;
  readonly folderDuplicateError: string;
  readonly folderNameRequiredError: string;
  readonly moveDeckAction: string;
  readonly moveDeckModalTitle: string;
  readonly moveDeckSourceLabel: string;
  readonly moveDeckConfirmBtn: string;
  readonly moveDeckLayoutsSummaryTitle: string;
  readonly moveDeckLayoutsMovedHint: string;
  readonly moveDeckLayoutsClonedHint: string;
  readonly moveDeckLayoutsOnlyBuiltinHint: string;
  readonly moveDeckSameFolderError: string;
  readonly moveDeckDuplicateDeckError: string;
  readonly moveDeckSuccessToast: string;
  readonly moveDeckSuccessWithLayoutsToast: string;
}

const PT_MESSAGES: Messages = {
  modeLocal: 'Local',
  modeOnlineDemo: 'Online Demo',
  menuFileLabel: 'Arquivo',
  menuGroupDecks: 'Apresentações',
  menuGroupLayouts: 'Layouts',
  menuNewDeck: 'Nova apresentação',
  menuOpenDeckFile: 'Abrir (.mdx / .zip)...',
  menuOpenLocalFolder: 'Abrir pasta local...',
  menuNewLayout: 'Novo layout',
  menuOpenLayoutFile: 'Abrir (.mdl)...',
  menuGroupWorkspace: 'Pasta de trabalho',
  menuSetWorkspaceDir: 'Definir pasta de trabalho...',
  workspaceModalTitle: 'Pasta de trabalho atual',
  workspaceModalDesc:
    'Escolha a pasta no disco onde suas apresentações (.mdx), layouts customizados (.mdl) e o estado auxiliar (.simpledecks/state.sqlite) são gravados.',
  workspaceCurrentLabel: 'Pasta ativa atual',
  workspaceNewPathLabel: 'Nova pasta de trabalho (aceita ~/...)',
  workspaceCopyCurrentLabel:
    'Copiar apresentações e layouts atuais para a nova pasta (sem sobrescrever arquivos existentes)',
  workspaceSaveBtn: 'Definir pasta',
  workspaceSwitchedToast: 'Pasta de trabalho atualizada!',
  workspaceSwitchedCopiedToast: 'Pasta de trabalho atualizada ({n} arquivo(s) copiado(s))!',
  collapseEditor: 'Recolher editor',
  expandEditor: 'Expandir editor (.mdx / .mdl)',
  resizeEditorLabel: 'Redimensionar editor lateral direito',
  phaseBadge: 'v0.1.1 · SDD',
  newProject: 'Novo Projeto',
  newDeck: 'Novo Deck',
  editor: 'Editor',
  slideLayout: 'Layout',
  deckPalette: 'Paleta',
  paletteFromLayout: 'Cores do layout',
  adaptOrphanBlocks: 'Adaptar blocos',
  fitSlideBtn: 'Ajustar encaixe',
  fitSlideOfflineToast: 'Texto apertado neste slide: enxugue o conteúdo no Editor ou escolha um layout com mais espaço.',
  insertImageBtn: '+ Imagem',
  insertImageToast: 'Imagem salva em assets/ e inserida no editor!',
  insertImageErrorToast: 'Não foi possível enviar a imagem (verifique se o servidor local está ativo e se o arquivo é PNG/JPG/WebP <= 5 MB).',
  layoutAppliedToast: 'Layout aplicado no slide',
  paletteAppliedToast: 'Paleta aplicada na apresentação',
  addDeck: 'Deck',
  appVersion: 'v0.1.1',
  aiWorkingStatus: 'IA trabalhando...',
  aiThinkingLabel: 'Processando pedido...',
  defaultLayout: 'Layout Padrão',
  exportLabel: 'Exportar',
  importLabel: 'Importar',
  presentF5: 'Apresentar (F5)',
  tabDecks: 'Apresentações',
  tabDeckEditor: 'Editor .mdx',
  tabLayouts: 'Layouts',
  tabLayoutEditor: 'Editor .mdl',
  collapseLayoutsPanel: 'Colapsar painel de layouts',
  expandLayoutsPanel: 'Expandir painel de layouts',
  resizeLayoutsPanelLabel: 'Redimensionar barra lateral direita de layouts',
  importLayoutsFromProjectBtn: 'Importar de outro projeto',
  importLayoutsModalTitle: 'Importar layouts de outro projeto',
  importLayoutsSourceProjectLabel: 'Projeto de origem',
  importLayoutsScopeLabel: 'O que importar',
  importLayoutsScopeAll: 'Todos os layouts do projeto selecionado',
  importLayoutsScopeSingle: 'Um layout específico (uma tela .mdl)',
  importLayoutsSelectSingleLabel: 'Layout a importar',
  importLayoutsEmptyHint: 'Ainda não há outros projetos com layouts personalizados para importar. Crie ou personalize layouts em outros projetos para reutilizá-los aqui.',
  importLayoutsConfirmBtn: 'Importar para este projeto',
  importLayoutsSuccessToast: '{n} layout(s) importado(s) para o projeto!',
  projectLayoutsEmptyHint: 'Este projeto ainda usa apenas os layouts padrão. Crie um layout, importe de outro projeto ou personalize um padrão.',
  builtinLayoutReadOnlyNotice: 'Layout padrão do SimpleDecks (somente leitura).',
  customizeLayoutInProjectBtn: 'Personalizar neste projeto',
  customizedLayoutToast: 'Layout copiado para o projeto e pronto para edição: {name}',
  applyLayoutToSlideBtn: 'Aplicar neste slide',
  layoutPreviewInUse: 'Em uso neste slide ✓',
  layoutPreviewEditBtn: 'Editar .mdl',
  layoutPreviewCustomizeBtn: 'Personalizar',
  layoutPreviewBlocksLabel: 'blocos',
  defaultTag: 'padrão',
  sourceSyncNotDeclaredHint: 'sem :: {id} neste slide',
  collapseSidebar: 'Colapsar barra lateral',
  expandSidebar: 'Expandir barra lateral',
  decksExplorerTitle: 'Pastas & Apresentações (.mdx)',
  layoutsExplorerTitle: 'Layouts LSD (.mdl)',
  addFolder: 'Pasta',
  addFolderTooltip: 'Criar nova pasta / projeto',
  addDeckTooltip: 'Criar nova apresentação (.mdx)',
  addLayout: 'Layout',
  addLayoutTooltip: 'Criar novo layout LSD (.mdl)',
  addLayoutFolderTooltip: 'Criar nova pasta de layouts',
  newLayoutFolderModalTitle: 'Nova Pasta de Layouts',
  renameFolderModalTitle: 'Renomear Pasta',
  renameFolderSuccessToast: 'Pasta renomeada para',
  confirmDeleteLayoutFolderBody:
    'A pasta de layouts "{name}" ({count} layout(s)) será movida para a lixeira. Você poderá restaurá-la depois.',
  confirmDeleteLayoutFolderInUseBody:
    'A pasta "{name}" contém layouts usados por {count} apresentação(ões). Se você apagá-la, esses slides ficarão órfãos e desformatados. A pasta ficará guardada na lixeira caso queira restaurar depois.',
  trashLabel: 'Lixeira',
  trashModalTitle: 'Lixeira · Itens excluídos',
  trashEmpty: 'A lixeira está vazia.',
  trashRestore: 'Restaurar',
  trashDeleteForever: 'Excluir definitivamente',
  trashEmptyAll: 'Esvaziar lixeira',
  trashMovedToast: 'Movido para a lixeira.',
  trashRestoredToast: 'Item restaurado com sucesso!',
  trashDeletedForeverToast: 'Item eliminado definitivamente.',
  confirmDeleteTitle: 'Mover para a lixeira?',
  confirmMoveToTrash: 'Mover para a lixeira',
  confirmDeleteFolderBody:
    'A pasta "{name}" ({count} apresentação(ões)) será movida para a lixeira. Você poderá restaurá-la depois.',
  confirmDeleteDeckBody:
    'A apresentação "{name}" será movida para a lixeira. Você poderá restaurá-la depois.',
  confirmDeleteLayoutBody:
    'O layout "{name}" será movido para a lixeira. Você poderá restaurá-lo depois.',
  confirmDeleteLayoutInUseTitle: 'Atenção: slides ficarão órfãos sem este layout',
  confirmDeleteLayoutInUseBody:
    'O layout "{name}" está sendo usado por {count} apresentação(ões). Se você apagá-lo, esses slides ficarão órfãos e desformatados (caindo no layout padrão). O layout ficará guardado na lixeira caso queira restaurar depois.',
  confirmDeleteLayoutAnywayBtn: 'Mover para a lixeira mesmo assim',
  confirmPermanentDeleteBody:
    'Eliminar "{name}" definitivamente? Essa ação não pode ser desfeita.',
  confirmEmptyTrashBody:
    'Eliminar definitivamente todos os {count} item(ns) da lixeira? Essa ação não pode ser desfeita.',
  renameAction: 'Renomear (F2)',
  renameDeckModalTitle: 'Renomear Apresentação (.mdx)',
  renameLayoutModalTitle: 'Renomear Layout (.mdl)',
  newNameLabel: 'Novo nome',
  renameConfirmBtn: 'Renomear',
  renameDuplicateError: 'Já existe um arquivo com esse nome.',
  renameDeckSuccessToast: 'Apresentação renomeada para',
  renameLayoutSuccessToast: 'Layout renomeado para',
  renameLayoutRefsTitle: 'Atualizar apresentações que usam este layout?',
  renameLayoutRefsBody:
    'Encontramos {count} apresentação(ões) usando "{old}". Deseja atualizar automaticamente todas elas para "{next}"?',
  renameLayoutUpdateAllBtn: 'Sim, renomear e atualizar apresentações',
  renameLayoutSkipUpdateBtn: 'Não atualizar apresentações',
  renameLayoutWarnTitle: 'Atenção: apresentações ficarão desformatadas',
  renameLayoutWarnBody:
    'Se você renomear "{old}" para "{next}" sem atualizar a biblioteca, {count} apresentação(ões) perderão a referência ao layout e ficarão desformatadas. Deseja desistir ou atualizar?',
  renameLayoutBackAndUpdateBtn: 'Atualizar apresentações agora',
  renameLayoutGiveUpBtn: 'Desistir (cancelar)',
  renameLayoutProceedBrokenBtn: 'Renomear mesmo assim',
  renameLayoutRevertTitle: 'Última chance de reverter',
  renameLayoutRevertBody:
    'O layout foi renomeado para "{next}", mas {count} apresentação(ões) agora estão desformatadas procurando "{old}". Você ainda pode reverter tudo imediatamente ou atualizar as apresentações.',
  renameLayoutRevertNowBtn: 'Reverter agora (desfazer)',
  renameLayoutFixNowBtn: 'Atualizar apresentações para o novo nome',
  renameLayoutKeepBrokenBtn: 'Manter assim mesmo',
  renameLayoutRevertedToast: 'Renomeação revertida! Layout e apresentações restaurados.',
  pinnedTag: 'fixa',
  docLinkLabel: 'Documentação · Sobre o SimpleDecks',
  prevSlide: '← Anterior',
  nextSlide: 'Próximo →',
  fullscreen: 'Tela Cheia',
  emptyDeck: 'Apresentação vazia. Abra o Editor para adicionar slides.',
  aiPlaceholder:
    'Peça à IA para estruturar slides .mdx, ajustar um layout LSD ou criar um diagrama Mermaid...',
  aiSendTitle: 'Enviar para IA',
  aiHelpTitle: 'Dúvidas e guia rápido',
  undo: 'Desfazer',
  redo: 'Refazer',
  diagnosticsZero: '0 avisos',
  diagnosticsCount: 'diagnósticos',
  close: 'Fechar',
  cancel: 'Cancelar',
  create: 'Criar',
  save: 'Salvar',
  savedBadge: 'Salvo ✓',
  saveShortcutTitle: 'Salvar alterações (Ctrl+S)',
  deleteLabel: 'Excluir',
  folderNameLabel: 'Nome da pasta / projeto',
  deckTitleLabel: 'Título da apresentação',
  fileNameLabel: 'Nome do arquivo',
  targetFolderLabel: 'Pasta de destino',
  createNewFolderOption: '+ Criar nova pasta...',
  newFolderNameLabel: 'Nome da nova pasta (projeto)',
  layoutSchemeLabel: 'Esquema de layouts para a nova pasta',
  layoutSchemeDefault: 'Usar layouts padrão (Layouts SimpleDecks)',
  layoutSchemeOwn: 'Criar esquema próprio nesta pasta (cópia editável)',
  layoutSchemeClone: 'Usar outra pasta como modelo',
  sourceLayoutFolderLabel: 'Pasta modelo de layouts',
  layoutScopeProjectGroup: 'Projeto',
  initialLayoutLabel: 'Layout padrão (default_layout)',
  linkLocalFolder: 'Vincular pasta do computador',
  linkLocalFolderUnsupported: 'Seu navegador não suporta seleção direta de pasta local.',
  newProjectModalTitle: 'Novo Projeto / Pasta Fixada',
  newDeckModalTitle: 'Nova Apresentação (.mdx)',
  newLayoutModalTitle: 'Novo Layout LSD (.mdl)',
  docsModalTitle: 'Sobre o SimpleDecks',
  helpModalTitle: 'Ajuda Rápida & Atalhos',
  editorMdxTitle: 'Editor .mdx',
  editorMdlTitle: 'Editor LSD .mdl',
  resizeSidebarLabel: 'Redimensionar barra lateral',
  savedLocally: 'Salvo localmente',
  exportModalTitle: 'Exportar Apresentação',
  importModalTitle: 'Importar Apresentação',
  exportPptxTitle: 'PowerPoint Editável (.pptx)',
  exportPptxDesc: 'Caixas de texto e tabelas nativas posicionadas pela grade LSD + Mermaid em PNG 3x.',
  exportPdfTitle: 'PDF 16:9 Nativo (Imprimir)',
  exportPdfDesc: '1 slide por página com fundos preservados via folha @media print dedicada.',
  exportZipTitle: 'Pacote Portável (.simpledeck.zip)',
  exportZipDesc: 'Inclui manifest.json, deck.mdx, layouts .mdl e imagens assets/* referenciadas (zero lock-in).',
  importZipTitle: 'Importar .simpledeck.zip / .mdx / .mdl',
  importZipDesc: 'Restaura uma apresentação exportada (com layouts e imagens) ou importa arquivos texto diretamente no estúdio.',
  importExternalDeckTitle: 'Importar PowerPoint / PDF (.pptx / .pdf)',
  importExternalDeckDesc:
    'Analisa apresentações externas para extração fiel 1:1 (Extrair conteúdo, $0) ou conversão assistida Com IA.',
  importExternalDeckLocalOnly: 'Disponível apenas no modo local (npm run start:local).',
  importExternalDeckPendingHeading: 'Arquivos .pptx / .pdf prontos na sessão',
  exportingStatus: 'Gerando arquivo...',
  exportSuccess: 'Exportação concluída com sucesso!',
  importSuccess: 'Importação concluída e salva localmente!',
  importSuccessWithAssets: 'Importação concluída ({n} imagem(ns) restaurada(s))!',
  importAssetsWarning: 'Importação concluída, mas {n} imagem(ns) não puderam ser enviadas ao servidor local.',
  importError: 'Não foi possível importar o arquivo selecionado.',
  aiDrawerTitle: 'Assistente IA · SimpleDecks',
  aiClearChat: 'Limpar',
  aiNewConversation: '+ Nova',
  aiUploadExternalDeck: '+ PPTX / PDF',
  aiUploadExternalDeckTooltip: 'Enviar .pptx ou .pdf para engenharia reversa (Visual → .mdx + .mdl)',
  aiExternalDeckConvertBtn: 'Extrair conteúdo',
  aiExternalDeckConvertAiBtn: 'Com IA',
  aiExternalDeckUploading: 'Analisando apresentação externa...',
  aiExternalDeckReadyToast: 'Arquivo analisado ({n} slides). Pronto para converter com a IA!',
  aiArchiveConversation: 'Arquivar',
  aiConversationsLabel: 'Conversas salvas no SQLite',
  aiConversationUntitled: 'Conversa nova',
  aiStop: 'Parar',
  aiModeLabel: 'Perfil editorial da IA',
  aiModeAuto: 'Perfil: Auto',
  aiModeExecutivo: 'Perfil: Executivo',
  aiModeDidatico: 'Perfil: Didático',
  aiModeTecnico: 'Perfil: Técnico',
  aiModePitch: 'Perfil: Pitch',
  aiApplyProposal: 'Aplicar no deck atual',
  aiApplyLayout: 'Aplicar layout',
  aiApplyAll: 'Aplicar todas',
  aiDismiss: 'Ignorar',
  aiDismissAll: 'Ignorar todas',
  aiAppliedState: 'Aplicada ✓',
  aiDismissedState: 'Ignorada',
  aiViewCode: 'Ver código',
  aiPendingBadge: 'pendente(s)',
  aiOpenConversation: 'Conversa',
  aiBatchAppliedToast: 'Propostas aplicadas em lote! (Desfazer para reverter)',
  aiSaveAsNewDeck: 'Salvar como novo deck',
  aiAppliedToast: 'Proposta aplicada e salva localmente! (Ctrl+Z / Desfazer para reverter)',
  aiProposalValid: '✓ Validado pelo domínio',
  aiCheckpointTitle: 'Checkpoint de execução',
  aiCheckpointAuthorize: 'Autorizar +{n} ciclos',
  aiCheckpointStop: 'Parar aqui',
  aiCheckpointContinued: 'Autorizado — continuando...',
  aiCheckpointStopped: 'Interrompido pelo usuário',
  aiCheckpointHighCostWarn: 'Atenção: custo projetado alto para o progresso atual',
  aiDisabledHint:
    'Assistente IA desabilitado neste modo (ou servidor local não iniciado). Para usar localmente, copie .env.example para .env, adicione OPENROUTER_API_KEY e rode npm run start:local.',
  menuNewFolder: 'Nova pasta',
  menuMoveDeck: 'Mover apresentação para pasta...',
  createStarterDeckOption: 'Criar apresentação inicial nesta pasta',
  folderCreatedToast: 'Pasta "{name}" criada!',
  folderDuplicateError: 'Já existe uma pasta com esse nome.',
  folderNameRequiredError: 'Informe um nome válido para a pasta.',
  moveDeckAction: 'Mover para pasta...',
  moveDeckModalTitle: 'Mover apresentação para pasta',
  moveDeckSourceLabel: 'Apresentação selecionada',
  moveDeckConfirmBtn: 'Mover apresentação',
  moveDeckLayoutsSummaryTitle: 'Layouts levados para a pasta irmã (layouts/)',
  moveDeckLayoutsMovedHint: 'Movidos (exclusivos desta apresentação): {list}',
  moveDeckLayoutsClonedHint: 'Clonados e atualizados no .mdx (em uso por outros decks): {list}',
  moveDeckLayoutsOnlyBuiltinHint:
    'Usa apenas layouts padrão (Layouts SimpleDecks), disponíveis automaticamente em qualquer pasta.',
  moveDeckSameFolderError: 'A apresentação já está nessa pasta.',
  moveDeckDuplicateDeckError: 'Já existe um arquivo "{name}" na pasta de destino.',
  moveDeckSuccessToast: 'Apresentação movida para "{folder}"!',
  moveDeckSuccessWithLayoutsToast:
    'Apresentação movida para "{folder}" levando {n} layout(s) para a pasta irmã!',
};

const EN_MESSAGES: Messages = {
  modeLocal: 'Local',
  modeOnlineDemo: 'Online Demo',
  menuFileLabel: 'File',
  menuGroupDecks: 'Presentations',
  menuGroupLayouts: 'Layouts',
  menuNewDeck: 'New presentation',
  menuOpenDeckFile: 'Open (.mdx / .zip)...',
  menuOpenLocalFolder: 'Open local folder...',
  menuNewLayout: 'New layout',
  menuOpenLayoutFile: 'Open (.mdl)...',
  menuGroupWorkspace: 'Workspace',
  menuSetWorkspaceDir: 'Set workspace folder...',
  workspaceModalTitle: 'Current workspace folder',
  workspaceModalDesc:
    'Choose the folder on disk where your presentations (.mdx), custom layouts (.mdl), and auxiliary state (.simpledecks/state.sqlite) are stored.',
  workspaceCurrentLabel: 'Active folder',
  workspaceNewPathLabel: 'New workspace folder (supports ~/...)',
  workspaceCopyCurrentLabel:
    'Copy current presentations and layouts to the new folder (without overwriting existing files)',
  workspaceSaveBtn: 'Set folder',
  workspaceSwitchedToast: 'Workspace folder updated!',
  workspaceSwitchedCopiedToast: 'Workspace folder updated ({n} file(s) copied)!',
  collapseEditor: 'Collapse editor',
  expandEditor: 'Expand editor (.mdx / .mdl)',
  resizeEditorLabel: 'Resize right editor sidebar',
  phaseBadge: 'v0.1.1 · SDD',
  newProject: 'New Project',
  newDeck: 'New Deck',
  editor: 'Editor',
  slideLayout: 'Layout',
  deckPalette: 'Palette',
  paletteFromLayout: 'Layout colors',
  adaptOrphanBlocks: 'Adapt blocks',
  fitSlideBtn: 'Fit content',
  fitSlideOfflineToast: 'Content is tight on this slide: trim text in the Editor or pick a layout with more space.',
  insertImageBtn: '+ Image',
  insertImageToast: 'Image saved to assets/ and inserted in the editor!',
  insertImageErrorToast: 'Could not upload image (check that the local server is running and the file is PNG/JPG/WebP <= 5 MB).',
  layoutAppliedToast: 'Layout applied to slide',
  paletteAppliedToast: 'Palette applied to presentation',
  addDeck: 'Deck',
  appVersion: 'v0.1.1',
  aiWorkingStatus: 'AI working...',
  aiThinkingLabel: 'Processing request...',
  defaultLayout: 'Default Layout',
  exportLabel: 'Export',
  importLabel: 'Import',
  presentF5: 'Present (F5)',
  tabDecks: 'Presentations',
  tabDeckEditor: '.mdx Editor',
  tabLayouts: 'Layouts',
  tabLayoutEditor: '.mdl Editor',
  collapseLayoutsPanel: 'Collapse layouts panel',
  expandLayoutsPanel: 'Expand layouts panel',
  resizeLayoutsPanelLabel: 'Resize right layouts sidebar',
  importLayoutsFromProjectBtn: 'Import from project',
  importLayoutsModalTitle: 'Import layouts from another project',
  importLayoutsSourceProjectLabel: 'Source project',
  importLayoutsScopeLabel: 'What to import',
  importLayoutsScopeAll: 'All layouts from selected project',
  importLayoutsScopeSingle: 'A specific layout (single .mdl screen)',
  importLayoutsSelectSingleLabel: 'Layout to import',
  importLayoutsEmptyHint: 'No other projects have custom layouts to import yet. Create or customize layouts in other projects to reuse them here.',
  importLayoutsConfirmBtn: 'Import into this project',
  importLayoutsSuccessToast: 'Imported {n} layout(s) into this project!',
  projectLayoutsEmptyHint: 'This project currently uses only default layouts. Create a layout, import from another project, or customize a default.',
  builtinLayoutReadOnlyNotice: 'SimpleDecks default layout (read-only).',
  customizeLayoutInProjectBtn: 'Customize in this project',
  customizedLayoutToast: 'Layout copied to project and ready to edit: {name}',
  applyLayoutToSlideBtn: 'Apply to slide',
  layoutPreviewInUse: 'Active on slide ✓',
  layoutPreviewEditBtn: 'Edit .mdl',
  layoutPreviewCustomizeBtn: 'Customize',
  layoutPreviewBlocksLabel: 'blocks',
  defaultTag: 'default',
  sourceSyncNotDeclaredHint: 'no :: {id} on this slide',
  collapseSidebar: 'Collapse sidebar',
  expandSidebar: 'Expand sidebar',
  decksExplorerTitle: 'Folders & Decks (.mdx)',
  layoutsExplorerTitle: 'LSD Layouts (.mdl)',
  addFolder: 'Folder',
  addFolderTooltip: 'Create new folder / project',
  addDeckTooltip: 'Create new presentation (.mdx)',
  addLayout: 'Layout',
  addLayoutTooltip: 'Create new LSD layout (.mdl)',
  addLayoutFolderTooltip: 'Create new layouts folder',
  newLayoutFolderModalTitle: 'New Layouts Folder',
  renameFolderModalTitle: 'Rename Folder',
  renameFolderSuccessToast: 'Folder renamed to',
  confirmDeleteLayoutFolderBody:
    'Layouts folder "{name}" ({count} layout(s)) will be moved to trash. You can restore it later.',
  confirmDeleteLayoutFolderInUseBody:
    'Folder "{name}" contains layouts used by {count} presentation(s). Deleting it will leave those slides orphaned and unformatted. It will remain in trash if you want to restore it later.',
  trashLabel: 'Trash',
  trashModalTitle: 'Trash · Deleted items',
  trashEmpty: 'Trash is empty.',
  trashRestore: 'Restore',
  trashDeleteForever: 'Delete permanently',
  trashEmptyAll: 'Empty trash',
  trashMovedToast: 'Moved to trash.',
  trashRestoredToast: 'Item restored successfully!',
  trashDeletedForeverToast: 'Item permanently deleted.',
  confirmDeleteTitle: 'Move to trash?',
  confirmMoveToTrash: 'Move to trash',
  confirmDeleteFolderBody:
    'Folder "{name}" ({count} presentation(s)) will be moved to trash. You can restore it later.',
  confirmDeleteDeckBody:
    'Presentation "{name}" will be moved to trash. You can restore it later.',
  confirmDeleteLayoutBody:
    'Layout "{name}" will be moved to trash. You can restore it later.',
  confirmDeleteLayoutInUseTitle: 'Warning: slides will become orphaned without this layout',
  confirmDeleteLayoutInUseBody:
    'Layout "{name}" is currently used by {count} presentation(s). Deleting it will leave those slides orphaned and unformatted (falling back to default). It will remain in trash if you want to restore it later.',
  confirmDeleteLayoutAnywayBtn: 'Move to trash anyway',
  confirmPermanentDeleteBody:
    'Permanently delete "{name}"? This action cannot be undone.',
  confirmEmptyTrashBody:
    'Permanently delete all {count} item(s) in trash? This action cannot be undone.',
  renameAction: 'Rename (F2)',
  renameDeckModalTitle: 'Rename Presentation (.mdx)',
  renameLayoutModalTitle: 'Rename Layout (.mdl)',
  newNameLabel: 'New name',
  renameConfirmBtn: 'Rename',
  renameDuplicateError: 'A file with that name already exists.',
  renameDeckSuccessToast: 'Presentation renamed to',
  renameLayoutSuccessToast: 'Layout renamed to',
  renameLayoutRefsTitle: 'Update presentations using this layout?',
  renameLayoutRefsBody:
    'Found {count} presentation(s) using "{old}". Update all of them automatically to "{next}"?',
  renameLayoutUpdateAllBtn: 'Yes, rename and update presentations',
  renameLayoutSkipUpdateBtn: 'Do not update presentations',
  renameLayoutWarnTitle: 'Warning: presentations will lose formatting',
  renameLayoutWarnBody:
    'If you rename "{old}" to "{next}" without updating the library, {count} presentation(s) will lose their layout reference and break formatting. Would you like to cancel or update?',
  renameLayoutBackAndUpdateBtn: 'Update presentations now',
  renameLayoutGiveUpBtn: 'Cancel rename',
  renameLayoutProceedBrokenBtn: 'Rename anyway',
  renameLayoutRevertTitle: 'Last chance to revert',
  renameLayoutRevertBody:
    'The layout was renamed to "{next}", leaving {count} presentation(s) unformatted looking for "{old}". You can still revert immediately or update the presentations now.',
  renameLayoutRevertNowBtn: 'Revert now (undo)',
  renameLayoutFixNowBtn: 'Update presentations to new name',
  renameLayoutKeepBrokenBtn: 'Keep as is',
  renameLayoutRevertedToast: 'Rename reverted! Layout and presentations restored.',
  pinnedTag: 'pinned',
  docLinkLabel: 'Documentation · About SimpleDecks',
  prevSlide: '← Previous',
  nextSlide: 'Next →',
  fullscreen: 'Fullscreen',
  emptyDeck: 'Empty presentation. Open the Editor to add slides.',
  aiPlaceholder:
    'Ask AI to draft .mdx slides, refine an LSD layout, or create a Mermaid diagram...',
  aiSendTitle: 'Send to AI',
  aiHelpTitle: 'Quick help & shortcuts',
  undo: 'Undo',
  redo: 'Redo',
  diagnosticsZero: '0 issues',
  diagnosticsCount: 'diagnostics',
  close: 'Close',
  cancel: 'Cancel',
  create: 'Create',
  save: 'Save',
  savedBadge: 'Saved ✓',
  saveShortcutTitle: 'Save changes (Ctrl+S)',
  deleteLabel: 'Delete',
  folderNameLabel: 'Project / folder name',
  deckTitleLabel: 'Presentation title',
  fileNameLabel: 'File name',
  targetFolderLabel: 'Target folder',
  createNewFolderOption: '+ Create new folder...',
  newFolderNameLabel: 'New folder (project) name',
  layoutSchemeLabel: 'Layout scheme for the new folder',
  layoutSchemeDefault: 'Use default layouts (Layouts SimpleDecks)',
  layoutSchemeOwn: 'Create own layout set in this folder (editable copy)',
  layoutSchemeClone: 'Use another folder as template',
  sourceLayoutFolderLabel: 'Template layout folder',
  layoutScopeProjectGroup: 'Project',
  initialLayoutLabel: 'Default layout (default_layout)',
  linkLocalFolder: 'Link local computer folder',
  linkLocalFolderUnsupported: 'Your browser does not support direct local folder linking.',
  newProjectModalTitle: 'New Project / Pinned Folder',
  newDeckModalTitle: 'New Presentation (.mdx)',
  newLayoutModalTitle: 'New LSD Layout (.mdl)',
  docsModalTitle: 'About SimpleDecks',
  helpModalTitle: 'Quick Help & Shortcuts',
  editorMdxTitle: '.mdx Editor',
  editorMdlTitle: 'LSD .mdl Editor',
  resizeSidebarLabel: 'Resize sidebar',
  savedLocally: 'Saved locally',
  exportModalTitle: 'Export Presentation',
  importModalTitle: 'Import Presentation',
  exportPptxTitle: 'Editable PowerPoint (.pptx)',
  exportPptxDesc: 'Native text boxes and tables mapped from LSD grid + 3x PNG Mermaid diagrams.',
  exportPdfTitle: 'Native 16:9 PDF (Print)',
  exportPdfDesc: '1 slide per page with preserved backgrounds using dedicated @media print styles.',
  exportZipTitle: 'Portable Package (.simpledeck.zip)',
  exportZipDesc: 'Includes manifest.json, deck.mdx, .mdl layouts, and referenced assets/* images (zero lock-in).',
  importZipTitle: 'Import .simpledeck.zip / .mdx / .mdl',
  importZipDesc: 'Restores an exported deck package (with layouts and images) or imports plain-text files directly into the studio.',
  importExternalDeckTitle: 'Import PowerPoint / PDF (.pptx / .pdf)',
  importExternalDeckDesc:
    'Analyzes external decks for 1:1 deterministic extraction (Extract content, $0) or AI-assisted conversion.',
  importExternalDeckLocalOnly: 'Available only in local mode (npm run start:local).',
  importExternalDeckPendingHeading: 'Uploaded .pptx / .pdf files in session',
  exportingStatus: 'Generating file...',
  exportSuccess: 'Export completed successfully!',
  importSuccess: 'Import completed and saved locally!',
  importSuccessWithAssets: 'Import completed ({n} image(s) restored)!',
  importAssetsWarning: 'Import completed, but {n} image(s) could not be uploaded to the local server.',
  importError: 'Could not import the selected file.',
  aiDrawerTitle: 'SimpleDecks AI Assistant',
  aiClearChat: 'Clear',
  aiNewConversation: '+ New',
  aiUploadExternalDeck: '+ PPTX / PDF',
  aiUploadExternalDeckTooltip: 'Upload .pptx or .pdf for reverse engineering (Visual → .mdx + .mdl)',
  aiExternalDeckConvertBtn: 'Extract content',
  aiExternalDeckConvertAiBtn: 'With AI',
  aiExternalDeckUploading: 'Analyzing external presentation...',
  aiExternalDeckReadyToast: 'File analyzed ({n} slides). Ready to convert with AI!',
  aiArchiveConversation: 'Archive',
  aiConversationsLabel: 'Saved SQLite conversations',
  aiConversationUntitled: 'New conversation',
  aiStop: 'Stop',
  aiModeLabel: 'AI editorial profile',
  aiModeAuto: 'Mode: Auto',
  aiModeExecutivo: 'Mode: Executive',
  aiModeDidatico: 'Mode: Didactic',
  aiModeTecnico: 'Mode: Technical',
  aiModePitch: 'Mode: Pitch',
  aiApplyProposal: 'Apply to current deck',
  aiApplyLayout: 'Apply layout',
  aiApplyAll: 'Apply all',
  aiDismiss: 'Dismiss',
  aiDismissAll: 'Dismiss all',
  aiAppliedState: 'Applied ✓',
  aiDismissedState: 'Dismissed',
  aiViewCode: 'View code',
  aiPendingBadge: 'pending',
  aiOpenConversation: 'Chat',
  aiBatchAppliedToast: 'All proposals applied! (Undo to revert)',
  aiSaveAsNewDeck: 'Save as new deck',
  aiAppliedToast: 'Proposal applied and saved locally! (Use Undo to revert)',
  aiProposalValid: '✓ Validated by domain',
  aiCheckpointTitle: 'Execution checkpoint',
  aiCheckpointAuthorize: 'Authorize +{n} cycles',
  aiCheckpointStop: 'Stop here',
  aiCheckpointContinued: 'Authorized — continuing...',
  aiCheckpointStopped: 'Stopped by user',
  aiCheckpointHighCostWarn: 'Warning: high projected cost for current progress',
  aiDisabledHint:
    'AI assistant is disabled in this mode (or local server is not running). To use locally, copy .env.example to .env, set OPENROUTER_API_KEY, and run npm run start:local.',
  menuNewFolder: 'New folder',
  menuMoveDeck: 'Move presentation to folder...',
  createStarterDeckOption: 'Create starter presentation in this folder',
  folderCreatedToast: 'Folder "{name}" created!',
  folderDuplicateError: 'A folder with this name already exists.',
  folderNameRequiredError: 'Enter a valid folder name.',
  moveDeckAction: 'Move to folder...',
  moveDeckModalTitle: 'Move presentation to folder',
  moveDeckSourceLabel: 'Selected presentation',
  moveDeckConfirmBtn: 'Move presentation',
  moveDeckLayoutsSummaryTitle: 'Layouts carried to sibling folder (layouts/)',
  moveDeckLayoutsMovedHint: 'Moved (exclusive to this deck): {list}',
  moveDeckLayoutsClonedHint: 'Cloned & updated in .mdx (shared with other decks): {list}',
  moveDeckLayoutsOnlyBuiltinHint:
    'Uses only default layouts (SimpleDecks Layouts), automatically available in every folder.',
  moveDeckSameFolderError: 'This presentation is already in that folder.',
  moveDeckDuplicateDeckError: 'A file named "{name}" already exists in the destination folder.',
  moveDeckSuccessToast: 'Presentation moved to "{folder}"!',
  moveDeckSuccessWithLayoutsToast:
    'Presentation moved to "{folder}" carrying {n} layout(s) to sibling folder!',
};

export const MESSAGES_BY_LOCALE: Readonly<Record<Locale, Messages>> = {
  pt: PT_MESSAGES,
  en: EN_MESSAGES,
};

export function getMessages(locale: Locale): Messages {
  return MESSAGES_BY_LOCALE[locale];
}
