import './styles/main.css';
import { createLayoutPicker } from './ui/layout-picker.js';
import {
  addAIReferenceDir,
  convertAIExternalDeckDirect,
  createAIConversation,
  fetchAIConversationDetail,
  fetchAIConversations,
  fetchAIExternalDecks,
  fetchAIReferenceDirs,
  fetchAIStatus,
  removeAIExternalDeck,
  removeAIReferenceDir,
  streamAIChat,
  updateAIConversation,
  uploadAIExternalDeck,
  type AIConversationSummary,
  type AIExternalDeckSummary,
  type AIReferenceDirSummary,
  type AIStatusResponse,
} from './ai/ai-client.js';
import {
  compactMessagesForApi,
  loadChatSession,
  saveChatSession,
  type AIChatCheckpoint,
  type EditorialMode,
  type StoredChatMessage,
} from './ai/chat-store.js';
import {
  applySlideUpdate,
  computeLineDiffSummary,
  extractAndValidateAIProposals,
  type AIProposal,
} from './ai/proposal-parser.js';
import {
  buildProposalDecisionKey,
  countPendingProposals,
  getProposalDecision,
  sortProposalsForBatchApply,
  type IndexedProposal,
  type ProposalDecision,
} from './ai/proposal-batch.js';
import {
  formatSlashHelpMessage,
  formatUnknownSlashCommandMessage,
  parseSlashCommand,
} from './ai/slash-commands.js';
import {
  applySlideLayoutChange,
  BUILTIN_LAYOUT_SOURCES,
  compileDeck,
  DECK_PALETTES,
  evaluateSlideFit,
  parseLsd,
  setDeckPaletteInMdx,
  type DeckDocument,
  type LsdLayout,
} from './domain/index.js';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type UndoHistoryState,
} from './editor/history.js';
import { locateMdlQuadRange, locateMdxBlockRange } from './editor/source-locator.js';
import {
  collectReferencedAssets,
  exportDeckToPptx,
  exportSimpleDeckZip,
  fetchReferencedAssets,
  importSimpleDeckZip,
  printDeckToPdf,
  rewriteAssetReferences,
  triggerBrowserDownload,
  uploadImportedAssets,
} from './export/index.js';
import { getMessages, type Locale } from './i18n/messages.js';
import { matchingLayoutCard } from './domain/layout-catalog.js';
import {
  attachStageScaler,
  getVirtualSlideDimensions,
  renderLayoutPreviewToElement,
  renderSlideToElement,
  startPresentation,
  type PresentationSession,
} from './render/index.js';
import {
  isLocalFolderPickerSupported,
  pickLocalProjectFolder,
} from './storage/fs-access.js';
import {
  loadWorkspace,
  saveWorkspace,
} from './storage/local-store.js';
import { createSmartWorkspaceStore } from './storage/server-store.js';
import {
  cloneLayoutsIntoProjectFolder,
  createCustomLayout,
  createDeckInFolder,
  createDeckWithProjectOptions,
  createDefaultWorkspaceSnapshot,
  createEmptyProjectFolder,
  createProjectFolder,
  customizeBuiltinLayoutForProject,
  emptyTrash,
  ensureExtension,
  ensureProjectLayoutFolder,
  findDecksReferencingLayout,
  findProjectLayoutFolder,
  getImportableLayoutFoldersForProject,
  getProjectFolderNameForDeck,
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
  updateLayoutReferencesInDecks,
  type ExplorerFolder,
  type LayoutReferenceImpact,
  type NewFolderLayoutScheme,
  type WorkspaceSnapshot,
} from './storage/workspace-ops.js';
import { createCodeEditorSurface } from './ui/code-editor-surface.js';
import { createAboutModalNodes } from './ui/about-modal.js';
import { createIcon, createSimpleDecksLogo } from './ui/icons.js';
import {
  createInitialShellState,
  getEffectiveLeftSidebarWidth,
  getEffectiveRightSidebarWidth,
  isLeftEditorVisible,
  isRightEditorVisible,
  resizeLeftSidebar,
  resizeRightSidebar,
  RIGHT_SIDEBAR_MAX_WIDTH,
  RIGHT_SIDEBAR_MIN_WIDTH,
  selectLeftTab,
  selectRightTab,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  toggleLeftSidebarCollapsed,
  toggleRightSidebarCollapsed,
  type ShellLayoutState,
  type SidebarPanelTabId,
} from './ui/shell-state.js';

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) {
    el.className = className;
  }
  if (text !== undefined) {
    el.textContent = text;
  }
  return el;
}

function parseAllLayouts(
  sources: Readonly<Record<string, string>>,
): Record<string, LsdLayout> {
  const parsed: Record<string, LsdLayout> = {};
  for (const [name, source] of Object.entries(sources)) {
    parsed[name] = parseLsd(source, name);
  }
  return parsed;
}

async function mountStudio(root: HTMLElement): Promise<void> {
  const workspaceStore = await createSmartWorkspaceStore();
  const storeAdapter = workspaceStore.adapter;
  let workspace: WorkspaceSnapshot = await loadWorkspace(storeAdapter).catch(() =>
    createDefaultWorkspaceSnapshot(),
  );
  // Persiste imediatamente eventual migração automática (ex.: IndexedDB → Pasta Real + SQLite ou consolidação de layouts)
  void saveWorkspace(workspace, storeAdapter);
  let shellLayout: ShellLayoutState = createInitialShellState();
  let parsedLayouts: Record<string, LsdLayout> = parseAllLayouts(workspace.layoutSources);
  let currentSlideIndex = 0;
  let selectedStageQuadId: string | null = null;
  let layoutFollowsSlide = true;
  let aiEditorialMode: EditorialMode = 'auto';
  let aiActiveConversationId: string | null = null;
  let aiConversations: AIConversationSummary[] = [];
  let aiServerHistoryAvailable = false;
  let aiProposalDecisions: Record<string, ProposalDecision> = {};

  function getFallbackLayout(): LsdLayout {
    const candidate = parsedLayouts['default.mdl'];
    if (candidate) {
      return candidate;
    }
    return parseLsd(BUILTIN_LAYOUT_SOURCES['default.mdl'] ?? '[ default ]', 'default.mdl');
  }

  let compiledDeck: DeckDocument = compileDeck(
    workspace.deckSources[workspace.selectedDeck] ?? '',
    { layouts: parsedLayouts, includeBuiltins: false },
  );

  // Histórico Undo/Redo independente por arquivo (deck ou layout)
  const historyMap = new Map<string, UndoHistoryState>();
  function getFileHistory(fileKey: string, currentContent: string): UndoHistoryState {
    const existing = historyMap.get(fileKey);
    if (existing) {
      return existing;
    }
    const created = createHistory(currentContent);
    historyMap.set(fileKey, created);
    return created;
  }

  let disconnectStageScaler: (() => void) | null = null;
  let disconnectLayoutPreviewScaler: (() => void) | null = null;
  let activePresentation: PresentationSession | null = null;
  let persistTimer: ReturnType<typeof setTimeout> | undefined;
  let leftEditorDebounceTimer: ReturnType<typeof setTimeout> | undefined;
  let rightEditorDebounceTimer: ReturnType<typeof setTimeout> | undefined;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
  let leftEditorDirty = false;
  let rightEditorDirty = false;

  function schedulePersist(): void {
    if (persistTimer !== undefined) {
      clearTimeout(persistTimer);
    }
    persistTimer = setTimeout(() => {
      void saveWorkspace(workspace, storeAdapter);
    }, 250);
  }

  function showToast(message: string): void {
    aiFeedback.textContent = message;
    aiFeedback.hidden = false;
    if (feedbackTimer !== undefined) {
      clearTimeout(feedbackTimer);
    }
    feedbackTimer = setTimeout(() => {
      aiFeedback.hidden = true;
    }, 4000);
  }

  root.replaceChildren();

  /* ------------------------------------------------------------------------
     Modal Genérico (Documentação, Ajuda, Novo Projeto, Novo Deck, Novo Layout)
     ------------------------------------------------------------------------ */
  const modalBackdrop = createElement('div', 'sd-modal-backdrop');
  modalBackdrop.hidden = true;
  modalBackdrop.setAttribute('role', 'dialog');
  modalBackdrop.setAttribute('aria-modal', 'true');

  const modalBox = createElement('div', 'sd-modal');
  const modalHeader = createElement('div', 'sd-modal-header');
  const modalTitle = createElement('h2');
  const modalCloseBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  modalCloseBtn.type = 'button';
  modalHeader.append(modalTitle, modalCloseBtn);

  const modalBody = createElement('div', 'sd-modal-body');
  modalBox.append(modalHeader, modalBody);
  modalBackdrop.append(modalBox);

  function closeModal(): void {
    modalBackdrop.hidden = true;
  }

  function openCustomModal(title: string, contentNodes: readonly Node[]): void {
    modalTitle.textContent = title;
    modalCloseBtn.textContent = getMessages(workspace.locale).close;
    modalBody.replaceChildren(...contentNodes);
    modalBackdrop.hidden = false;
  }

  function openInfoModal(
    title: string,
    paragraphs: readonly string[],
    bullets: readonly string[],
  ): void {
    const nodes: Node[] = [];
    for (const text of paragraphs) {
      nodes.push(createElement('p', undefined, text));
    }
    if (bullets.length > 0) {
      const list = createElement('ul', 'sd-modal-list');
      for (const item of bullets) {
        list.append(createElement('li', undefined, item));
      }
      nodes.push(list);
    }
    openCustomModal(title, nodes);
    modalCloseBtn.focus();
  }

  modalCloseBtn.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (event: MouseEvent) => {
    if (event.target === modalBackdrop) {
      closeModal();
    }
  });

  function openDocsModal(): void {
    const m = getMessages(workspace.locale);
    openCustomModal(m.docsModalTitle, createAboutModalNodes(workspace.locale));
    modalCloseBtn.focus();
  }

  function openHelpModal(): void {
    const m = getMessages(workspace.locale);
    if (workspace.locale === 'en') {
      openInfoModal(
        m.helpModalTitle,
        [
          'Use the .mdx Editor tab on the left and the .mdl Editor tab on the right to edit live with Undo/Redo, Click-to-Source sync, and linter diagnostics.',
        ],
        [
          'Fullscreen presentation: click Present or press F5.',
          'Slide shortcuts: Arrow keys, Space, PageUp/PageDown, or hjkl; Esc/q to exit; ? for quick overlay.',
          '.mdx format: separate slides with ---, target quads with :: <id>, bind default_layout and palette in YAML frontmatter.',
          'Resize sidebars: drag the left or right vertical divider (locked when collapsed).',
        ],
      );
      return;
    }

    openInfoModal(
      m.helpModalTitle,
      [
        'Use a aba Editor .mdx na barra esquerda e a aba Editor .mdl na barra direita para editar ao vivo com Desfazer/Refazer, Click-to-Source e diagnósticos do linter.',
      ],
      [
        'Apresentar em Tela Cheia: clique em Apresentar ou pressione F5.',
        'Navegação na apresentação: setas, Espaço, PageUp/PageDown ou hjkl; sair com Esc ou q; atalhos com ?.',
        'Formato .mdx: slides separados por ---, blocos por :: <id>, default_layout e palette no frontmatter YAML.',
        'Redimensionamento: arraste as divisórias verticais esquerda ou direita (bloqueadas quando recolhidas).',
      ],
    );
  }

  function openNewProjectModal(): void {
    const m = getMessages(workspace.locale);
    const form = createElement('form', 'sd-form');

    const nameField = createElement('div', 'sd-field');
    const nameLabel = createElement('label', undefined, m.folderNameLabel);
    nameLabel.htmlFor = 'sd-new-project-name';
    const nameInput = createElement('input', 'sd-input');
    nameInput.id = 'sd-new-project-name';
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = 'meu-projeto';
    nameField.append(nameLabel, nameInput);

    const starterRow = createElement('label', 'sd-checkbox-row');
    const starterCheck = createElement('input');
    starterCheck.type = 'checkbox';
    starterCheck.checked = false;
    starterRow.append(starterCheck, document.createTextNode(m.createStarterDeckOption));

    const { field: layoutField, select: layoutSelect } = createLayoutPicker(
      'sd-new-project-layout', m.initialLayoutLabel, 'capa.mdl', workspace.locale,
      workspace.layoutSources, parsedLayouts, compiledDeck.meta,
    );
    layoutField.hidden = true;
    starterCheck.addEventListener('change', () => {
      layoutField.hidden = !starterCheck.checked;
    });

    const errorEl = createElement('p', 'sd-form-error');
    errorEl.hidden = true;

    const actions = createElement('div', 'sd-form-actions');
    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);
    const submitBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.create);
    submitBtn.type = 'submit';
    actions.append(cancelBtn, submitBtn);

    form.append(nameField, starterRow, layoutField, errorEl, actions);

    form.addEventListener('submit', (event: SubmitEvent) => {
      event.preventDefault();
      errorEl.hidden = true;
      if (starterCheck.checked) {
        workspace = createProjectFolder(workspace, nameInput.value, layoutSelect.value);
        shellLayout = selectLeftTab(shellLayout, 'editor');
        currentSlideIndex = 0;
        selectedStageQuadId = null;
        layoutFollowsSlide = true;
        recompileCurrentDeck();
        schedulePersist();
        closeModal();
        renderAll();
        showToast(m.savedLocally);
        return;
      }

      const created = createEmptyProjectFolder(workspace, nameInput.value);
      if (!created.ok) {
        errorEl.textContent =
          created.reason === 'DUPLICATE' ? m.folderDuplicateError : m.folderNameRequiredError;
        errorEl.hidden = false;
        return;
      }
      workspace = created.snapshot;
      schedulePersist();
      closeModal();
      renderAll();
      showToast(m.folderCreatedToast.replace('{name}', created.folder.name));
    });

    const localDivider = createElement('div', 'sd-form-divider');
    const linkFolderBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
    linkFolderBtn.type = 'button';
    linkFolderBtn.append(createIcon('folder-open', 14), document.createTextNode(m.linkLocalFolder));
    if (!isLocalFolderPickerSupported()) {
      linkFolderBtn.disabled = true;
      localDivider.append(
        linkFolderBtn,
        createElement('p', 'sd-panel-copy', m.linkLocalFolderUnsupported),
      );
    } else {
      linkFolderBtn.addEventListener('click', () => {
        void pickLocalProjectFolder()
          .then((result) => {
            if (!result) {
              return;
            }
            workspace = importExternalFolder(
              workspace,
              result.folderName,
              result.decks,
              result.layouts,
            );
            parsedLayouts = parseAllLayouts(workspace.layoutSources);
            shellLayout = selectLeftTab(shellLayout, 'tree');
            currentSlideIndex = 0;
            selectedStageQuadId = null;
            layoutFollowsSlide = true;
            recompileCurrentDeck();
            schedulePersist();
            closeModal();
            renderAll();
            showToast(m.savedLocally);
          })
          .catch(() => {
            // Usuário cancelou o seletor nativo
          });
      });
      localDivider.append(linkFolderBtn);
    }

    openCustomModal(m.newProjectModalTitle, [form, localDivider]);
    nameInput.focus();
  }

  function openNewDeckModal(): void {
    const m = getMessages(workspace.locale);
    const form = createElement('form', 'sd-form');
    const NEW_FOLDER_SENTINEL = '__create_new_folder__';

    const currentProjectName = getProjectFolderNameForDeck(workspace.selectedDeck);
    const currentFolder = workspace.deckFolders.find((f) => f.name === currentProjectName);

    const folderField = createElement('div', 'sd-field');
    const folderLabel = createElement('label', undefined, m.targetFolderLabel);
    folderLabel.htmlFor = 'sd-new-deck-folder';
    const folderSelect = createElement('select', 'sd-select');
    folderSelect.id = 'sd-new-deck-folder';
    for (const folder of workspace.deckFolders) {
      const opt = createElement('option', undefined, folder.name);
      opt.value = folder.id;
      if (currentFolder && folder.id === currentFolder.id) {
        opt.selected = true;
      }
      folderSelect.append(opt);
    }
    const createFolderOpt = createElement('option', undefined, m.createNewFolderOption);
    createFolderOpt.value = NEW_FOLDER_SENTINEL;
    folderSelect.append(createFolderOpt);
    folderField.append(folderLabel, folderSelect);

    // Sub-bloco visível somente quando o usuário escolhe criar uma nova pasta
    const newFolderGroup = createElement('div', 'sd-form-divider');
    newFolderGroup.hidden = true;

    const newFolderNameField = createElement('div', 'sd-field');
    const newFolderNameLabel = createElement('label', undefined, m.newFolderNameLabel);
    newFolderNameLabel.htmlFor = 'sd-new-deck-folder-name';
    const newFolderNameInput = createElement('input', 'sd-input');
    newFolderNameInput.id = 'sd-new-deck-folder-name';
    newFolderNameInput.type = 'text';
    newFolderNameInput.placeholder = 'cliente-acme';
    newFolderNameField.append(newFolderNameLabel, newFolderNameInput);

    const schemeField = createElement('div', 'sd-field');
    const schemeLabel = createElement('label', undefined, m.layoutSchemeLabel);
    schemeLabel.htmlFor = 'sd-new-deck-layout-scheme';
    const schemeSelect = createElement('select', 'sd-select');
    schemeSelect.id = 'sd-new-deck-layout-scheme';
    const schemeOptions: ReadonlyArray<readonly [NewFolderLayoutScheme, string]> = [
      ['default', m.layoutSchemeDefault],
      ['own', m.layoutSchemeOwn],
      ['clone-folder', m.layoutSchemeClone],
    ];
    for (const [val, label] of schemeOptions) {
      const opt = createElement('option', undefined, label);
      opt.value = val;
      schemeSelect.append(opt);
    }
    schemeField.append(schemeLabel, schemeSelect);

    const sourceFolderField = createElement('div', 'sd-field');
    sourceFolderField.hidden = true;
    const sourceFolderLabel = createElement('label', undefined, m.sourceLayoutFolderLabel);
    sourceFolderLabel.htmlFor = 'sd-new-deck-source-layout-folder';
    const sourceFolderSelect = createElement('select', 'sd-select');
    sourceFolderSelect.id = 'sd-new-deck-source-layout-folder';
    for (const lFolder of workspace.layoutFolders) {
      if (lFolder.files.length === 0) {
        continue;
      }
      const opt = createElement(
        'option',
        undefined,
        `${lFolder.name} (${lFolder.files.length})`,
      );
      opt.value = lFolder.id;
      sourceFolderSelect.append(opt);
    }
    sourceFolderField.append(sourceFolderLabel, sourceFolderSelect);

    newFolderGroup.append(newFolderNameField, schemeField, sourceFolderField);

    const titleField = createElement('div', 'sd-field');
    const titleLabel = createElement('label', undefined, m.deckTitleLabel);
    titleLabel.htmlFor = 'sd-new-deck-title';
    const titleInput = createElement('input', 'sd-input');
    titleInput.id = 'sd-new-deck-title';
    titleInput.type = 'text';
    titleInput.required = true;
    titleInput.placeholder = 'Arquitetura v2';
    titleField.append(titleLabel, titleInput);

    const fileField = createElement('div', 'sd-field');
    const fileLabel = createElement('label', undefined, m.fileNameLabel);
    fileLabel.htmlFor = 'sd-new-deck-file';
    const fileInput = createElement('input', 'sd-input');
    fileInput.id = 'sd-new-deck-file';
    fileInput.type = 'text';
    fileInput.placeholder = 'arquitetura-v2.mdx';
    fileField.append(fileLabel, fileInput);

    const layoutPickerSlot = createElement('div');
    let activeLayoutSelect: HTMLSelectElement;

    const rebuildLayoutPicker = (): void => {
      const isNew = folderSelect.value === NEW_FOLDER_SENTINEL;
      const targetFolder = !isNew
        ? workspace.deckFolders.find((f) => f.id === folderSelect.value)
        : null;
      const scoped = targetFolder
        ? getScopedLayoutsForDeck(workspace, `${targetFolder.name}/_new.mdx`)
        : getScopedLayoutsForDeck(workspace, '');
      const scopedSources: Record<string, string> = {};
      for (const name of scoped.allAllowed) {
        const src = workspace.layoutSources[name];
        if (typeof src === 'string') {
          scopedSources[name] = src;
        }
      }
      const preferredDefault =
        scoped.projectLayouts[0] ??
        ('painel_ia.mdl' in scopedSources ? 'painel_ia.mdl' : (scoped.allAllowed[0] ?? 'capa.mdl'));
      const picker = createLayoutPicker(
        'sd-new-deck-layout',
        m.initialLayoutLabel,
        preferredDefault,
        workspace.locale,
        scopedSources,
        parsedLayouts,
        compiledDeck.meta,
      );
      activeLayoutSelect = picker.select;
      layoutPickerSlot.replaceChildren(picker.field);
    };

    const syncNewFolderControls = (): void => {
      const isNew = folderSelect.value === NEW_FOLDER_SENTINEL;
      newFolderGroup.hidden = !isNew;
      newFolderNameInput.required = isNew;
      const scheme = schemeSelect.value as NewFolderLayoutScheme;
      sourceFolderField.hidden = !isNew || scheme !== 'clone-folder';
      // Quando o usuário cria esquema próprio ou clona pasta, o layout inicial será escolhido automaticamente do esquema criado
      layoutPickerSlot.hidden = isNew && scheme !== 'default';
      if (!layoutPickerSlot.hidden) {
        rebuildLayoutPicker();
      }
    };

    rebuildLayoutPicker();
    folderSelect.addEventListener('change', syncNewFolderControls);
    schemeSelect.addEventListener('change', syncNewFolderControls);

    const actions = createElement('div', 'sd-form-actions');
    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);
    const submitBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.create);
    submitBtn.type = 'submit';
    actions.append(cancelBtn, submitBtn);

    form.append(folderField, newFolderGroup, titleField, fileField, layoutPickerSlot, actions);

    form.addEventListener('submit', (event: SubmitEvent) => {
      event.preventDefault();
      const rawFile = fileInput.value.trim().length > 0 ? fileInput.value : titleInput.value;
      const isNew = folderSelect.value === NEW_FOLDER_SENTINEL;
      const scheme = schemeSelect.value as NewFolderLayoutScheme;
      const created = createDeckWithProjectOptions(workspace, {
        folderMode: isNew ? 'new' : 'existing',
        ...(!isNew ? { existingFolderId: folderSelect.value } : {}),
        ...(isNew
          ? {
              newFolderName: newFolderNameInput.value,
              layoutScheme: scheme,
              ...(scheme === 'clone-folder'
                ? { sourceLayoutFolderId: sourceFolderSelect.value }
                : {}),
            }
          : {}),
        rawFileName: rawFile,
        title: titleInput.value,
        defaultLayout:
          isNew && scheme !== 'default'
            ? ''
            : (activeLayoutSelect?.value ?? 'capa.mdl'),
      });
      workspace = created.snapshot;
      parsedLayouts = parseAllLayouts(workspace.layoutSources);
      shellLayout = selectLeftTab(shellLayout, 'editor');
      currentSlideIndex = 0;
      selectedStageQuadId = null;
      layoutFollowsSlide = true;
      recompileCurrentDeck();
      schedulePersist();
      closeModal();
      renderAll();
      showToast(m.savedLocally);
    });

    openCustomModal(m.newDeckModalTitle, [form]);
    titleInput.focus();
  }

  function openMoveDeckModal(deckKey: string, fileName: string): void {
    if (!(deckKey in workspace.deckSources)) {
      return;
    }

    // Se o usuário editou a apresentação ativa sem salvar, sincroniza antes de migrar
    if (deckKey === workspace.selectedDeck && leftEditorDirty) {
      workspace = {
        ...workspace,
        deckSources: {
          ...workspace.deckSources,
          [deckKey]: leftEditorSurface.textarea.value,
        },
      };
      leftEditorDirty = false;
    }

    const m = getMessages(workspace.locale);
    const sourceFolderName = getProjectFolderNameForDeck(deckKey) ?? '';
    const otherFolders = workspace.deckFolders.filter((f) => f.name !== sourceFolderName);
    const form = createElement('form', 'sd-form');

    const sourceField = createElement('div', 'sd-field');
    sourceField.append(
      createElement('label', undefined, m.moveDeckSourceLabel),
      createElement('code', 'sd-workspace-current-path', deckKey),
    );

    const NEW_FOLDER_VALUE = '__NEW__';
    const folderField = createElement('div', 'sd-field');
    const folderLabel = createElement('label', undefined, m.targetFolderLabel);
    folderLabel.htmlFor = 'sd-move-deck-folder';
    const folderSelect = createElement('select', 'sd-input');
    folderSelect.id = 'sd-move-deck-folder';
    for (const folder of otherFolders) {
      const opt = createElement('option', undefined, folder.name);
      opt.value = folder.id;
      folderSelect.append(opt);
    }
    const newOpt = createElement('option', undefined, m.createNewFolderOption);
    newOpt.value = NEW_FOLDER_VALUE;
    folderSelect.append(newOpt);
    folderSelect.value = otherFolders[0]?.id ?? NEW_FOLDER_VALUE;
    folderField.append(folderLabel, folderSelect);

    const newFolderField = createElement('div', 'sd-field');
    const newFolderLabel = createElement('label', undefined, m.newFolderNameLabel);
    newFolderLabel.htmlFor = 'sd-move-deck-new-folder';
    const newFolderInput = createElement('input', 'sd-input');
    newFolderInput.id = 'sd-move-deck-new-folder';
    newFolderInput.type = 'text';
    newFolderInput.placeholder = 'cliente-acme';
    newFolderField.append(newFolderLabel, newFolderInput);

    const summaryCard = createElement('div', 'sd-about-guide-card');
    const summaryTitle = createElement('strong', undefined, m.moveDeckLayoutsSummaryTitle);
    const summaryLines = createElement('div', 'sd-about-guide-hint');
    summaryCard.append(summaryTitle, summaryLines);

    const errorEl = createElement('p', 'sd-form-error');
    errorEl.hidden = true;

    const refreshDestinationState = (): void => {
      const isNew = folderSelect.value === NEW_FOLDER_VALUE;
      newFolderField.hidden = !isNew;
      newFolderInput.required = isNew;

      const selectedFolderName = isNew
        ? newFolderInput.value.trim()
        : (otherFolders.find((f) => f.id === folderSelect.value)?.name ?? '');

      const plan = inspectDeckMigrationLayouts(workspace, deckKey, selectedFolderName);
      summaryLines.replaceChildren();

      if (plan.movedLayouts.length === 0 && plan.clonedLayouts.length === 0) {
        summaryLines.append(createElement('p', undefined, m.moveDeckLayoutsOnlyBuiltinHint));
      } else {
        if (plan.movedLayouts.length > 0) {
          summaryLines.append(
            createElement(
              'p',
              undefined,
              m.moveDeckLayoutsMovedHint.replace('{list}', plan.movedLayouts.join(', ')),
            ),
          );
        }
        if (plan.clonedLayouts.length > 0) {
          summaryLines.append(
            createElement(
              'p',
              undefined,
              m.moveDeckLayoutsClonedHint.replace('{list}', plan.clonedLayouts.join(', ')),
            ),
          );
        }
      }
    };

    folderSelect.addEventListener('change', () => {
      errorEl.hidden = true;
      refreshDestinationState();
    });
    newFolderInput.addEventListener('input', () => {
      errorEl.hidden = true;
      refreshDestinationState();
    });
    refreshDestinationState();

    const actions = createElement('div', 'sd-form-actions');
    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);
    const submitBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.moveDeckConfirmBtn);
    submitBtn.type = 'submit';
    actions.append(cancelBtn, submitBtn);

    form.append(sourceField, folderField, newFolderField, summaryCard, errorEl, actions);

    form.addEventListener('submit', (event: SubmitEvent) => {
      event.preventDefault();
      errorEl.hidden = true;
      const isNew = folderSelect.value === NEW_FOLDER_VALUE;
      const result = moveDeckToFolder(workspace, {
        deckKey,
        destinationMode: isNew ? 'new' : 'existing',
        ...(isNew
          ? { newFolderName: newFolderInput.value }
          : { existingFolderId: folderSelect.value }),
      });

      if (!result.ok) {
        if (result.reason === 'SAME_FOLDER') {
          errorEl.textContent = m.moveDeckSameFolderError;
        } else if (result.reason === 'DUPLICATE_FOLDER') {
          errorEl.textContent = m.folderDuplicateError;
        } else if (result.reason === 'DUPLICATE_DECK') {
          errorEl.textContent = m.moveDeckDuplicateDeckError.replace('{name}', fileName);
        } else {
          errorEl.textContent = m.folderNameRequiredError;
        }
        errorEl.hidden = false;
        return;
      }

      workspace = result.snapshot;
      if (workspace.selectedDeck === result.newDeckKey) {
        leftEditorDirty = false;
        selectedStageQuadId = null;
        layoutFollowsSlide = true;
        leftEditorSurface.clearHighlight();
        rightEditorSurface.clearHighlight();
        recompileCurrentDeck();
      }
      schedulePersist();
      closeModal();
      renderAll();

      const carriedCount = result.movedLayouts.length + result.clonedLayouts.length;
      const toastMsg =
        carriedCount > 0
          ? m.moveDeckSuccessWithLayoutsToast
              .replace('{folder}', result.targetFolderName)
              .replace('{n}', String(carriedCount))
          : m.moveDeckSuccessToast.replace('{folder}', result.targetFolderName);
      showToast(toastMsg);
    });

    openCustomModal(m.moveDeckModalTitle, [form]);
    if (folderSelect.value === NEW_FOLDER_VALUE) {
      newFolderInput.focus();
    } else {
      folderSelect.focus();
    }
  }

  function openImportLayoutsFromProjectModal(): void {
    const m = getMessages(workspace.locale);
    const currentProjectName =
      getProjectFolderNameForDeck(workspace.selectedDeck) ?? 'personalizados';
    const importableFolders = getImportableLayoutFoldersForProject(workspace, currentProjectName);

    if (importableFolders.length === 0) {
      const emptyCopy = createElement('p', 'sd-panel-copy', m.importLayoutsEmptyHint);
      const actions = createElement('div', 'sd-form-actions');
      const okBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.close);
      okBtn.type = 'button';
      okBtn.addEventListener('click', closeModal);
      actions.append(okBtn);
      openCustomModal(m.importLayoutsModalTitle, [emptyCopy, actions]);
      okBtn.focus();
      return;
    }

    const form = createElement('form', 'sd-form');

    const sourceField = createElement('div', 'sd-field');
    const sourceLabel = createElement('label', undefined, m.importLayoutsSourceProjectLabel);
    sourceLabel.htmlFor = 'sd-import-layouts-source';
    const sourceSelect = createElement('select', 'sd-select');
    sourceSelect.id = 'sd-import-layouts-source';
    for (const folder of importableFolders) {
      const count = folder.files.filter((f) => f in workspace.layoutSources).length;
      const opt = createElement('option', undefined, `${folder.name} (${count})`);
      opt.value = folder.id;
      sourceSelect.append(opt);
    }
    sourceField.append(sourceLabel, sourceSelect);

    const scopeField = createElement('div', 'sd-field');
    scopeField.append(createElement('label', undefined, m.importLayoutsScopeLabel));
    const radioGroup = createElement('div', 'sd-radio-group');

    const allLabel = createElement('label', 'sd-radio-option');
    const allRadio = createElement('input');
    allRadio.type = 'radio';
    allRadio.name = 'sd-import-layouts-scope';
    allRadio.value = 'all';
    allRadio.checked = true;
    allLabel.append(allRadio, document.createTextNode(m.importLayoutsScopeAll));

    const singleLabel = createElement('label', 'sd-radio-option');
    const singleRadio = createElement('input');
    singleRadio.type = 'radio';
    singleRadio.name = 'sd-import-layouts-scope';
    singleRadio.value = 'single';
    singleLabel.append(singleRadio, document.createTextNode(m.importLayoutsScopeSingle));

    radioGroup.append(allLabel, singleLabel);
    scopeField.append(radioGroup);

    const singleField = createElement('div', 'sd-field');
    singleField.hidden = true;
    const singleSelectLabel = createElement('label', undefined, m.importLayoutsSelectSingleLabel);
    singleSelectLabel.htmlFor = 'sd-import-layouts-single';
    const singleSelect = createElement('select', 'sd-select');
    singleSelect.id = 'sd-import-layouts-single';
    singleField.append(singleSelectLabel, singleSelect);

    const rebuildSingleOptions = (): void => {
      const folder = importableFolders.find((f) => f.id === sourceSelect.value) ?? importableFolders[0];
      singleSelect.replaceChildren();
      for (const fileName of folder?.files ?? []) {
        if (!(fileName in workspace.layoutSources)) {
          continue;
        }
        const opt = createElement('option', undefined, fileName);
        opt.value = fileName;
        singleSelect.append(opt);
      }
      singleField.hidden = !singleRadio.checked;
    };

    rebuildSingleOptions();
    sourceSelect.addEventListener('change', rebuildSingleOptions);
    allRadio.addEventListener('change', rebuildSingleOptions);
    singleRadio.addEventListener('change', rebuildSingleOptions);

    const actions = createElement('div', 'sd-form-actions');
    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);
    const submitBtn = createElement(
      'button',
      'sd-menu-btn sd-menu-btn--primary',
      m.importLayoutsConfirmBtn,
    );
    submitBtn.type = 'submit';
    actions.append(cancelBtn, submitBtn);

    form.append(sourceField, scopeField, singleField, actions);

    form.addEventListener('submit', (event: SubmitEvent) => {
      event.preventDefault();
      const sourceFolder =
        importableFolders.find((f) => f.id === sourceSelect.value) ?? importableFolders[0];
      if (!sourceFolder) {
        return;
      }
      const chosenLayouts = singleRadio.checked
        ? (singleSelect.value ? [singleSelect.value] : [])
        : sourceFolder.files.filter((f) => f in workspace.layoutSources);
      if (chosenLayouts.length === 0) {
        return;
      }
      const cloned = cloneLayoutsIntoProjectFolder(
        workspace,
        currentProjectName,
        chosenLayouts,
        sourceFolder.name,
      );
      workspace = cloned.snapshot;
      if (cloned.createdLayouts.length > 0) {
        workspace = { ...workspace, selectedLayout: cloned.createdLayouts[0]! };
        layoutFollowsSlide = false;
      }
      parsedLayouts = parseAllLayouts(workspace.layoutSources);
      shellLayout = selectRightTab(shellLayout, 'tree');
      schedulePersist();
      closeModal();
      renderAll();
      showToast(m.importLayoutsSuccessToast.replace('{n}', String(cloned.createdLayouts.length)));
    });

    openCustomModal(m.importLayoutsModalTitle, [form]);
    sourceSelect.focus();
  }

  function openNewLayoutModal(): void {
    const m = getMessages(workspace.locale);
    const form = createElement('form', 'sd-form');

    const fileField = createElement('div', 'sd-field');
    const fileLabel = createElement('label', undefined, m.fileNameLabel);
    fileLabel.htmlFor = 'sd-new-layout-file';
    const fileInput = createElement('input', 'sd-input');
    fileInput.id = 'sd-new-layout-file';
    fileInput.type = 'text';
    fileInput.required = true;
    fileInput.placeholder = 'meu-layout.mdl';
    fileField.append(fileLabel, fileInput);

    // Permite escolher em qual projeto/pasta de layouts criar (mantendo Layouts SimpleDecks só com os padrão)
    const folderField = createElement('div', 'sd-field');
    const folderLabel = createElement('label', undefined, m.targetFolderLabel);
    folderLabel.htmlFor = 'sd-new-layout-folder';
    const folderSelect = createElement('select', 'sd-select');
    folderSelect.id = 'sd-new-layout-folder';

    const currentProjectName = getProjectFolderNameForDeck(workspace.selectedDeck);
    const seenLower = new Set<string>();
    const targetOptions: Array<{ readonly value: string; readonly label: string; readonly selected: boolean }> = [];

    for (const proj of workspace.deckFolders) {
      const lower = proj.name.toLowerCase();
      if (seenLower.has(lower)) {
        continue;
      }
      seenLower.add(lower);
      targetOptions.push({
        value: `project:${proj.name}`,
        label: proj.name,
        selected: currentProjectName !== null && lower === currentProjectName.toLowerCase(),
      });
    }
    for (const lFolder of workspace.layoutFolders) {
      if (lFolder.id === LAYOUT_LIBRARY_FOLDER_ID) {
        continue;
      }
      const lower = lFolder.name.toLowerCase();
      if (seenLower.has(lower)) {
        continue;
      }
      seenLower.add(lower);
      targetOptions.push({
        value: `folder:${lFolder.id}`,
        label: lFolder.name,
        selected: false,
      });
    }
    if (targetOptions.length === 0) {
      targetOptions.push({ value: 'project:personalizados', label: 'personalizados', selected: true });
    }
    for (const item of targetOptions) {
      const opt = createElement('option', undefined, item.label);
      opt.value = item.value;
      if (item.selected) {
        opt.selected = true;
      }
      folderSelect.append(opt);
    }
    folderField.append(folderLabel, folderSelect);
    form.append(folderField);

    const actions = createElement('div', 'sd-form-actions');
    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);
    const submitBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.create);
    submitBtn.type = 'submit';
    actions.append(cancelBtn, submitBtn);

    form.append(fileField, actions);

    form.addEventListener('submit', (event: SubmitEvent) => {
      event.preventDefault();
      const chosen = folderSelect.value;
      let targetFolderId: string | undefined;
      if (chosen.startsWith('project:')) {
        const ensured = ensureProjectLayoutFolder(workspace, chosen.slice('project:'.length));
        workspace = ensured.snapshot;
        targetFolderId = ensured.folderId;
      } else if (chosen.startsWith('folder:')) {
        targetFolderId = chosen.slice('folder:'.length);
      }
      workspace = createCustomLayout(
        workspace,
        fileInput.value,
        undefined,
        targetFolderId,
      );
      parsedLayouts = parseAllLayouts(workspace.layoutSources);
      layoutFollowsSlide = false;
      shellLayout = selectRightTab(shellLayout, 'editor');
      schedulePersist();
      closeModal();
      renderAll();
      showToast(m.savedLocally);
    });

    openCustomModal(m.newLayoutModalTitle, [form]);
    fileInput.focus();
  }

  function openWorkspaceLocationModal(): void {
    const m = getMessages(workspace.locale);
    const currentDir = workspaceStore.getWorkspaceDir() ?? '.local-data/workspace';

    const desc = createElement('p', undefined, m.workspaceModalDesc);
    const form = createElement('form', 'sd-form');

    const currentField = createElement('div', 'sd-field');
    currentField.append(
      createElement('label', undefined, m.workspaceCurrentLabel),
      createElement('code', 'sd-workspace-current-path', currentDir),
    );

    const pathField = createElement('div', 'sd-field');
    const pathLabel = createElement('label', undefined, m.workspaceNewPathLabel);
    pathLabel.htmlFor = 'sd-workspace-dir-input';
    const pathInput = createElement('input', 'sd-input');
    pathInput.id = 'sd-workspace-dir-input';
    pathInput.type = 'text';
    pathInput.required = true;
    pathInput.placeholder = '~/SimpleDecks';
    pathInput.value = currentDir;
    pathField.append(pathLabel, pathInput);

    const copyRow = createElement('label', 'sd-checkbox-row');
    const copyCheckbox = createElement('input');
    copyCheckbox.type = 'checkbox';
    copyCheckbox.checked = true;
    copyRow.append(copyCheckbox, createElement('span', undefined, m.workspaceCopyCurrentLabel));

    const errorEl = createElement('p', 'sd-form-error');
    errorEl.hidden = true;

    const actions = createElement('div', 'sd-form-actions');
    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);
    const submitBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.workspaceSaveBtn);
    submitBtn.type = 'submit';
    actions.append(cancelBtn, submitBtn);

    form.append(currentField, pathField, copyRow, errorEl, actions);

    form.addEventListener('submit', (event: SubmitEvent) => {
      event.preventDefault();
      const targetPath = pathInput.value.trim();
      if (!targetPath) {
        return;
      }
      errorEl.hidden = true;
      submitBtn.disabled = true;

      void (async () => {
        try {
          await saveWorkspace(workspace, storeAdapter);
          const result = await workspaceStore.switchWorkspaceDir(targetPath, copyCheckbox.checked);
          if (!result.ok) {
            errorEl.textContent = result.errorMessage;
            errorEl.hidden = false;
            submitBtn.disabled = false;
            return;
          }

          if (result.initialized) {
            workspace = await loadWorkspace(storeAdapter).catch(() =>
              createDefaultWorkspaceSnapshot(),
            );
          } else {
            workspace = {
              ...createDefaultWorkspaceSnapshot(),
              locale: workspace.locale,
            };
            await saveWorkspace(workspace, storeAdapter);
          }

          parsedLayouts = parseAllLayouts(workspace.layoutSources);
          currentSlideIndex = 0;
          selectedStageQuadId = null;
          layoutFollowsSlide = true;
          recompileCurrentDeck();
          syncSelectedLayoutWithActiveSlide();
          closeModal();
          renderAll();
          showToast(
            result.copiedFiles > 0
              ? m.workspaceSwitchedCopiedToast.replace('{n}', String(result.copiedFiles))
              : m.workspaceSwitchedToast,
          );
        } finally {
          submitBtn.disabled = false;
        }
      })();
    });

    openCustomModal(m.workspaceModalTitle, [desc, form]);
    pathInput.focus();
    pathInput.select();
  }

  /* ------------------------------------------------------------------------
     Barra Superior — Menu Enxuto (Arquivo · Paleta · Exportar · Apresentar · Lixeira | PT/EN)
     ------------------------------------------------------------------------ */
  const header = createElement('header', 'sd-session-bar');
  const topbarLeft = createElement('div', 'sd-topbar-left');

  const topbarMenu = createElement('nav', 'sd-topbar-menu');
  topbarMenu.setAttribute('aria-label', 'Menu principal do estúdio');

  // 1º item: Menu suspenso Arquivo (blocos Apresentações e Layouts)
  const fileMenuWrap = createElement('div', 'sd-dropdown');
  const btnFileMenu = createElement('button', 'sd-menu-btn');
  btnFileMenu.type = 'button';
  btnFileMenu.setAttribute('aria-haspopup', 'menu');
  btnFileMenu.setAttribute('aria-expanded', 'false');
  const btnFileMenuLabel = createElement('span');
  btnFileMenu.append(btnFileMenuLabel, createIcon('chevron-down', 13));

  const fileMenuPanel = createElement('div', 'sd-dropdown-panel');
  fileMenuPanel.setAttribute('role', 'menu');
  fileMenuPanel.hidden = true;

  const menuDecksHeading = createElement('div', 'sd-dropdown-section');
  const menuNewDeckItem = createElement('button', 'sd-dropdown-item');
  menuNewDeckItem.type = 'button';
  menuNewDeckItem.setAttribute('role', 'menuitem');
  const menuNewDeckLabel = createElement('span');
  menuNewDeckItem.append(createIcon('file-plus', 14), menuNewDeckLabel);

  const menuNewFolderItem = createElement('button', 'sd-dropdown-item');
  menuNewFolderItem.type = 'button';
  menuNewFolderItem.setAttribute('role', 'menuitem');
  const menuNewFolderLabel = createElement('span');
  menuNewFolderItem.append(createIcon('folder-plus', 14), menuNewFolderLabel);

  const menuMoveDeckItem = createElement('button', 'sd-dropdown-item');
  menuMoveDeckItem.type = 'button';
  menuMoveDeckItem.setAttribute('role', 'menuitem');
  const menuMoveDeckLabel = createElement('span');
  menuMoveDeckItem.append(createIcon('folder-open', 14), menuMoveDeckLabel);

  const menuOpenDeckItem = createElement('button', 'sd-dropdown-item');
  menuOpenDeckItem.type = 'button';
  menuOpenDeckItem.setAttribute('role', 'menuitem');
  const menuOpenDeckLabel = createElement('span');
  menuOpenDeckItem.append(createIcon('file-deck', 14), menuOpenDeckLabel);

  const menuLayoutsHeading = createElement('div', 'sd-dropdown-section');
  const menuNewLayoutItem = createElement('button', 'sd-dropdown-item');
  menuNewLayoutItem.type = 'button';
  menuNewLayoutItem.setAttribute('role', 'menuitem');
  const menuNewLayoutLabel = createElement('span');
  menuNewLayoutItem.append(createIcon('layout-grid', 14), menuNewLayoutLabel);

  const menuOpenLayoutItem = createElement('button', 'sd-dropdown-item');
  menuOpenLayoutItem.type = 'button';
  menuOpenLayoutItem.setAttribute('role', 'menuitem');
  const menuOpenLayoutLabel = createElement('span');
  menuOpenLayoutItem.append(createIcon('folder-open', 14), menuOpenLayoutLabel);

  const menuWorkspaceDivider = createElement('div', 'sd-dropdown-divider');
  const menuWorkspaceHeading = createElement('div', 'sd-dropdown-section');
  const menuWorkspaceDirItem = createElement('button', 'sd-dropdown-item');
  menuWorkspaceDirItem.type = 'button';
  menuWorkspaceDirItem.setAttribute('role', 'menuitem');
  const menuWorkspaceDirLabel = createElement('span');
  menuWorkspaceDirItem.append(createIcon('folder-open', 14), menuWorkspaceDirLabel);
  const showWorkspaceDirMenu = workspaceStore.mode === 'filesystem+sqlite';
  menuWorkspaceDivider.hidden = !showWorkspaceDirMenu;
  menuWorkspaceHeading.hidden = !showWorkspaceDirMenu;
  menuWorkspaceDirItem.hidden = !showWorkspaceDirMenu;

  const openDeckFileInput = createElement('input');
  openDeckFileInput.type = 'file';
  openDeckFileInput.accept = '.mdx,.zip,.simpledeck.zip';
  openDeckFileInput.hidden = true;

  const openLayoutFileInput = createElement('input');
  openLayoutFileInput.type = 'file';
  openLayoutFileInput.accept = '.mdl';
  openLayoutFileInput.hidden = true;

  fileMenuPanel.append(
    menuDecksHeading,
    menuNewDeckItem,
    menuNewFolderItem,
    menuMoveDeckItem,
    menuOpenDeckItem,
    createElement('div', 'sd-dropdown-divider'),
    menuLayoutsHeading,
    menuNewLayoutItem,
    menuOpenLayoutItem,
    menuWorkspaceDivider,
    menuWorkspaceHeading,
    menuWorkspaceDirItem,
  );
  fileMenuWrap.append(btnFileMenu, fileMenuPanel, openDeckFileInput, openLayoutFileInput);

  // 2º item: Select de Paleta
  const paletteSelect = createElement('select', 'sd-select-compact');
  paletteSelect.setAttribute('aria-label', 'Paleta de cores da apresentação');

  // 3º item: Exportar
  const btnExport = createElement('button', 'sd-menu-btn');
  btnExport.type = 'button';
  const btnExportLabel = createElement('span');
  btnExport.append(createIcon('download', 14), btnExportLabel);

  // 4º item: Importar (ao lado de Exportar)
  const btnImport = createElement('button', 'sd-menu-btn');
  btnImport.type = 'button';
  const btnImportLabel = createElement('span');
  btnImport.append(createIcon('upload', 14), btnImportLabel);

  // 5º item: Apresentar (F5)
  const btnPresent = createElement('button', 'sd-menu-btn sd-menu-btn--primary');
  btnPresent.type = 'button';
  const btnPresentLabel = createElement('span');
  btnPresent.append(createIcon('play', 13), btnPresentLabel);

  // Último item do bloco esquerdo: Lixeira
  const btnTrash = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  btnTrash.type = 'button';
  const btnTrashLabel = createElement('span');
  btnTrash.append(createIcon('trash', 14), btnTrashLabel);

  topbarMenu.append(
    fileMenuWrap,
    paletteSelect,
    btnExport,
    btnImport,
    btnPresent,
    btnTrash,
  );
  topbarLeft.append(topbarMenu);

  const topbarRight = createElement('div', 'sd-topbar-right');
  const langBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  langBtn.type = 'button';
  langBtn.setAttribute('aria-label', 'Alternar idioma PT / EN');
  topbarRight.append(langBtn);

  header.append(topbarLeft, topbarRight);

  /* ------------------------------------------------------------------------
     Shell Principal — Esquerda (.mdx) · Centro (Palco/IA) · Direita (.mdl)
     ------------------------------------------------------------------------ */
  const shell = createElement('div', 'sd-shell');

  const sidebar = createElement('aside', 'sd-sidebar');
  const sidebarHeader = createElement('div', 'sd-sidebar-header');
  const leftTablist = createElement('div', 'sd-tablist');
  leftTablist.setAttribute('role', 'tablist');

  const tabLeftTree = createElement('button', 'sd-tab');
  tabLeftTree.type = 'button';
  tabLeftTree.setAttribute('role', 'tab');
  const tabLeftTreeLabel = createElement('span');
  tabLeftTree.append(createIcon('file-deck', 14), tabLeftTreeLabel);

  const tabLeftEditor = createElement('button', 'sd-tab');
  tabLeftEditor.type = 'button';
  tabLeftEditor.setAttribute('role', 'tab');
  const tabLeftEditorLabel = createElement('span');
  tabLeftEditor.append(createIcon('code', 14), tabLeftEditorLabel);

  leftTablist.append(tabLeftTree, tabLeftEditor);

  const collapseBtn = createElement('button', 'sd-collapse-btn');
  collapseBtn.type = 'button';
  collapseBtn.append(createIcon('chevron-left', 16));

  sidebarHeader.append(leftTablist, collapseBtn);

  // Rail esquerda colapsada (44px)
  const rail = createElement('div', 'sd-rail');

  const expandBtn = createElement('button', 'sd-rail-btn');
  expandBtn.type = 'button';
  expandBtn.append(createIcon('chevron-right', 16));

  const railLeftTreeBtn = createElement('button', 'sd-rail-btn');
  railLeftTreeBtn.type = 'button';
  railLeftTreeBtn.append(createIcon('file-deck', 16));

  const railLeftEditorBtn = createElement('button', 'sd-rail-btn');
  railLeftEditorBtn.type = 'button';
  railLeftEditorBtn.append(createIcon('code', 16));

  const railDocsBtn = createElement('button', 'sd-rail-btn');
  railDocsBtn.type = 'button';
  railDocsBtn.append(createSimpleDecksLogo(18));

  const railFooter = createElement('div', 'sd-rail-footer');
  railFooter.append(railDocsBtn);

  rail.append(
    expandBtn,
    createElement('div', 'sd-rail-divider'),
    railLeftTreeBtn,
    railLeftEditorBtn,
    createElement('div', 'sd-rail-spacer'),
    railFooter,
  );

  const decksExplorerBody = createElement('div', 'sd-explorer-body');
  const leftEditorSurface = createCodeEditorSurface();

  const sidebarFooter = createElement('div', 'sd-sidebar-footer');
  const docLinkBtn = createElement('button', 'sd-doc-link');
  docLinkBtn.type = 'button';
  const docBrandWrap = createElement('span', 'sd-doc-brand-wrap');
  const docBrandName = createElement('span', 'sd-doc-brand-name', 'SimpleDecks');
  const docVersionText = createElement('span', 'sd-doc-version');
  docBrandWrap.append(docBrandName, docVersionText);
  docLinkBtn.append(createSimpleDecksLogo(18), docBrandWrap);
  sidebarFooter.append(docLinkBtn);

  sidebar.append(rail, sidebarHeader, decksExplorerBody, leftEditorSurface.root, sidebarFooter);

  // Splitter vertical esquerdo
  const splitter = createElement('div', 'sd-splitter');
  splitter.setAttribute('role', 'separator');
  splitter.setAttribute('aria-orientation', 'vertical');
  splitter.setAttribute('aria-valuemin', String(SIDEBAR_MIN_WIDTH));
  splitter.setAttribute('aria-valuemax', String(SIDEBAR_MAX_WIDTH));
  splitter.tabIndex = 0;

  /* ------------------------------------------------------------------------
     Área Central — Palco 16:9 + Controles do Slide + Barra Inferior de IA
     ------------------------------------------------------------------------ */
  const workspaceEl = createElement('main', 'sd-workspace');
  const workspaceBody = createElement('div', 'sd-workspace-body');

  const stageArea = createElement('section', 'sd-stage-area');
  const stageViewport = createElement('div', 'sd-stage-viewport');
  const stageRatioBox = createElement('div', 'sd-stage-ratio-box');
  stageViewport.append(stageRatioBox);

  const stageControls = createElement('div', 'sd-stage-controls');
  const prevSlideBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  prevSlideBtn.type = 'button';
  const slideCounter = createElement('span', 'sd-stage-counter');
  const nextSlideBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  nextSlideBtn.type = 'button';
  const slideLayoutSelect = createElement('select', 'sd-stage-layout-select');
  slideLayoutSelect.setAttribute('aria-label', 'Layout do slide atual');
  const layoutChip = createElement('span', 'sd-stage-status-chip');
  layoutChip.hidden = true;
  const adaptLayoutBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle sd-stage-adapt-btn');
  adaptLayoutBtn.type = 'button';
  adaptLayoutBtn.hidden = true;
  const fitSlideBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle sd-stage-adapt-btn');
  fitSlideBtn.type = 'button';
  fitSlideBtn.hidden = true;
  const fullscreenBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary');
  fullscreenBtn.type = 'button';
  const fullscreenBtnLabel = createElement('span');
  fullscreenBtn.append(createIcon('play', 13), fullscreenBtnLabel);

  stageControls.append(
    prevSlideBtn,
    slideCounter,
    nextSlideBtn,
    slideLayoutSelect,
    layoutChip,
    adaptLayoutBtn,
    fitSlideBtn,
    fullscreenBtn,
  );
  stageArea.append(stageViewport, stageControls);
  workspaceBody.append(stageArea);

  /* ------------------------------------------------------------------------
     Splitter Vertical Direito + Barra Lateral Direita de Layouts (.mdl)
     ------------------------------------------------------------------------ */
  const rightSplitter = createElement('div', 'sd-splitter');
  rightSplitter.setAttribute('role', 'separator');
  rightSplitter.setAttribute('aria-orientation', 'vertical');
  rightSplitter.setAttribute('aria-valuemin', String(RIGHT_SIDEBAR_MIN_WIDTH));
  rightSplitter.setAttribute('aria-valuemax', String(RIGHT_SIDEBAR_MAX_WIDTH));
  rightSplitter.tabIndex = 0;

  const rightSidebar = createElement('aside', 'sd-editor-sidebar');

  // Rail direita colapsada (44px, simétrica à rail esquerda)
  const rightRail = createElement('div', 'sd-rail');
  const rightExpandBtn = createElement('button', 'sd-rail-btn');
  rightExpandBtn.type = 'button';
  rightExpandBtn.append(createIcon('chevron-left', 16));

  const railRightTreeBtn = createElement('button', 'sd-rail-btn');
  railRightTreeBtn.type = 'button';
  railRightTreeBtn.append(createIcon('layout-grid', 16));

  const railRightEditorBtn = createElement('button', 'sd-rail-btn');
  railRightEditorBtn.type = 'button';
  railRightEditorBtn.append(createIcon('code', 16));

  const rightRailFooter = createElement('div', 'sd-rail-footer');
  rightRail.append(
    rightExpandBtn,
    createElement('div', 'sd-rail-divider'),
    railRightTreeBtn,
    railRightEditorBtn,
    createElement('div', 'sd-rail-spacer'),
    rightRailFooter,
  );

  // Cabeçalho da barra lateral direita quando expandida (colapso à esquerda + 2 abas)
  const rightSidebarHeader = createElement('div', 'sd-sidebar-header');
  const rightCollapseBtn = createElement('button', 'sd-collapse-btn sd-collapse-btn--right');
  rightCollapseBtn.type = 'button';
  rightCollapseBtn.append(createIcon('chevron-right', 16));

  const rightTablist = createElement('div', 'sd-tablist');
  rightTablist.setAttribute('role', 'tablist');

  const tabRightTree = createElement('button', 'sd-tab');
  tabRightTree.type = 'button';
  tabRightTree.setAttribute('role', 'tab');
  const tabRightTreeLabel = createElement('span');
  tabRightTree.append(createIcon('layout-grid', 14), tabRightTreeLabel);

  const tabRightEditor = createElement('button', 'sd-tab');
  tabRightEditor.type = 'button';
  tabRightEditor.setAttribute('role', 'tab');
  const tabRightEditorLabel = createElement('span');
  tabRightEditor.append(createIcon('code', 14), tabRightEditorLabel);

  rightTablist.append(tabRightTree, tabRightEditor);
  rightSidebarHeader.append(rightCollapseBtn, rightTablist);

  const layoutsTreePane = createElement('div', 'sd-layouts-tree-pane');
  const layoutsExplorerBody = createElement('div', 'sd-explorer-body');

  // Mini-prévia fixa na base da aba Layouts (não sobrescreve o palco central)
  const layoutPreviewCard = createElement('section', 'sd-layout-mini-preview');
  layoutPreviewCard.setAttribute('aria-label', 'Pré-visualização do layout selecionado');
  const layoutPreviewHeader = createElement('div', 'sd-layout-mini-header');
  const layoutPreviewName = createElement('span', 'sd-layout-mini-name');
  const layoutPreviewMeta = createElement('span', 'sd-layout-mini-meta');
  layoutPreviewHeader.append(layoutPreviewName, layoutPreviewMeta);

  const layoutPreviewDesc = createElement('p', 'sd-layout-mini-desc');
  layoutPreviewDesc.hidden = true;

  const layoutPreviewFrame = createElement('div', 'sd-layout-mini-frame');

  const layoutPreviewActions = createElement('div', 'sd-layout-mini-actions');
  const layoutPreviewApplyBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary');
  layoutPreviewApplyBtn.type = 'button';
  const layoutPreviewEditBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  layoutPreviewEditBtn.type = 'button';
  layoutPreviewActions.append(layoutPreviewApplyBtn, layoutPreviewEditBtn);

  layoutPreviewCard.append(
    layoutPreviewHeader,
    layoutPreviewDesc,
    layoutPreviewFrame,
    layoutPreviewActions,
  );
  layoutsTreePane.append(layoutsExplorerBody, layoutPreviewCard);

  const rightEditorSurface = createCodeEditorSurface();
  const applyLayoutToSlideBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  applyLayoutToSlideBtn.type = 'button';
  applyLayoutToSlideBtn.hidden = true;
  rightEditorSurface.filebarExtraEl.append(applyLayoutToSlideBtn);

  const rightSidebarFooter = createElement('div', 'sd-editor-sidebar-footer');
  const rightFooterHint = createElement('span', 'sd-editor-footer-hint', 'Ctrl+S · .mdl');
  rightSidebarFooter.append(rightFooterHint);

  rightSidebar.append(
    rightRail,
    rightSidebarHeader,
    layoutsTreePane,
    rightEditorSurface.root,
    rightSidebarFooter,
  );

  // Barra Inferior Centro-Direita (mesma altura 48px do rodapé lateral) + Gaveta IA estilo Karu-Live
  const aiDock = createElement('footer', 'sd-ai-dock');

  const aiDrawer = createElement('section', 'sd-ai-drawer');
  aiDrawer.hidden = true;
  aiDrawer.setAttribute('aria-label', 'Conversa com assistente de IA');

  const aiDrawerHeader = createElement('div', 'sd-ai-drawer-header');
  const aiDrawerTitleWrap = createElement('div', 'sd-ai-drawer-title');
  const aiDrawerTitleText = createElement('span');
  const aiStatusPill = createElement('span', 'sd-badge', 'Verificando...');
  aiDrawerTitleWrap.append(createIcon('sparkles', 14), aiDrawerTitleText, aiStatusPill);

  const aiDrawerActions = createElement('div', 'sd-ai-drawer-actions');
  const aiConvSelect = createElement('select', 'sd-ai-conv-select');
  aiConvSelect.hidden = true;
  const aiNewConvBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  aiNewConvBtn.type = 'button';
  aiNewConvBtn.hidden = true;
  const aiExtDeckInput = createElement('input');
  aiExtDeckInput.type = 'file';
  aiExtDeckInput.accept = '.pptx,.pdf';
  aiExtDeckInput.hidden = true;
  const aiModeSelect = createElement('select', 'sd-ai-mode-select');
  const aiStopBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  aiStopBtn.type = 'button';
  aiStopBtn.hidden = true;
  const aiClearBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle');
  aiClearBtn.type = 'button';
  const aiCloseDrawerBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', '×');
  aiCloseDrawerBtn.type = 'button';
  aiDrawerActions.append(
    aiConvSelect,
    aiNewConvBtn,
    aiExtDeckInput,
    aiModeSelect,
    aiStopBtn,
    aiClearBtn,
    aiCloseDrawerBtn,
  );
  aiDrawerHeader.append(aiDrawerTitleWrap, aiDrawerActions);

  const aiRefDirsBar = createElement('div', 'sd-ai-refdirs-bar');
  aiRefDirsBar.hidden = true;

  const aiMessagesEl = createElement('div', 'sd-ai-messages');
  aiDrawer.append(aiDrawerHeader, aiRefDirsBar, aiMessagesEl);

  const aiForm = createElement('form', 'sd-ai-bar');

  const aiLeadingBtn = createElement('button', 'sd-ai-leading-btn');
  aiLeadingBtn.type = 'button';
  aiLeadingBtn.title = 'Abrir/fechar histórico da IA';
  aiLeadingBtn.setAttribute('aria-label', 'Abrir ou fechar conversa da IA');
  const aiPendingBadge = createElement('span', 'sd-ai-pending-badge');
  aiPendingBadge.hidden = true;
  aiLeadingBtn.append(createIcon('sparkles', 15), aiPendingBadge);

  const aiInput = createElement('input', 'sd-ai-input');
  aiInput.type = 'text';

  const aiSendBtn = createElement('button', 'sd-ai-send-btn');
  aiSendBtn.type = 'submit';
  aiSendBtn.append(createIcon('send-arrow', 14));

  const aiHelpBtn = createElement('button', 'sd-ai-help-btn');
  aiHelpBtn.type = 'button';
  aiHelpBtn.append(createIcon('help-circle', 14));

  aiForm.append(aiLeadingBtn, aiInput, aiSendBtn, aiHelpBtn);
  const aiFeedback = createElement('div', 'sd-ai-feedback');
  aiFeedback.hidden = true;
  aiFeedback.setAttribute('aria-live', 'polite');

  aiDock.append(aiDrawer, aiFeedback, aiForm);
  workspaceEl.append(workspaceBody, aiDock);

  const contextMenuEl = createElement('div', 'sd-context-menu');
  contextMenuEl.hidden = true;
  contextMenuEl.setAttribute('role', 'menu');

  function closeContextMenu(): void {
    contextMenuEl.hidden = true;
    contextMenuEl.replaceChildren();
  }

  function openContextMenu(
    clientX: number,
    clientY: number,
    entries: readonly {
      readonly label: string;
      readonly danger?: boolean;
      readonly onSelect: () => void;
    }[],
  ): void {
    contextMenuEl.replaceChildren();
    for (const entry of entries) {
      const btn = createElement(
        'button',
        entry.danger ? 'sd-context-menu-item sd-context-menu-item--danger' : 'sd-context-menu-item',
        entry.label,
      );
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      btn.addEventListener('click', () => {
        closeContextMenu();
        entry.onSelect();
      });
      contextMenuEl.append(btn);
    }
    contextMenuEl.hidden = false;
    const menuWidth = 200;
    const menuHeight = entries.length * 34 + 12;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, clientX));
    const top = Math.max(8, Math.min(window.innerHeight - menuHeight - 8, clientY));
    contextMenuEl.style.left = `${left}px`;
    contextMenuEl.style.top = `${top}px`;
  }

  document.addEventListener('click', (event: MouseEvent) => {
    if (!contextMenuEl.hidden && !contextMenuEl.contains(event.target as Node)) {
      closeContextMenu();
    }
  });
  window.addEventListener('blur', closeContextMenu);

  shell.append(sidebar, splitter, workspaceEl, rightSplitter, rightSidebar);
  root.append(header, shell, modalBackdrop, contextMenuEl);

  /* ------------------------------------------------------------------------
     Recompilação e Renderização
     ------------------------------------------------------------------------ */
  function syncSelectedLayoutWithActiveSlide(): void {
    const activeSlide = compiledDeck.slides[currentSlideIndex];
    const targetLayout = activeSlide?.layoutRef ?? compiledDeck.meta.defaultLayout;
    if (
      targetLayout &&
      targetLayout in workspace.layoutSources &&
      workspace.selectedLayout !== targetLayout
    ) {
      workspace = { ...workspace, selectedLayout: targetLayout };
      rightEditorDirty = false;
    }
  }

  function recompileCurrentDeck(): void {
    const raw = workspace.deckSources[workspace.selectedDeck] ?? '';
    compiledDeck = compileDeck(raw, {
      layouts: parsedLayouts,
      includeBuiltins: false,
    });
    currentSlideIndex = Math.max(
      0,
      Math.min(Math.max(0, compiledDeck.slides.length - 1), currentSlideIndex),
    );
    if (layoutFollowsSlide) {
      syncSelectedLayoutWithActiveSlide();
    }
  }

  function applyStaticStrings(): void {
    const m = getMessages(workspace.locale);
    document.documentElement.lang = workspace.locale === 'pt' ? 'pt-BR' : 'en';

    btnFileMenuLabel.textContent = m.menuFileLabel;
    menuDecksHeading.textContent = m.menuGroupDecks;
    menuNewDeckLabel.textContent = m.menuNewDeck;
    menuNewFolderLabel.textContent = m.menuNewFolder;
    menuMoveDeckLabel.textContent = m.menuMoveDeck;
    menuOpenDeckLabel.textContent = m.menuOpenDeckFile;
    menuLayoutsHeading.textContent = m.menuGroupLayouts;
    menuNewLayoutLabel.textContent = m.menuNewLayout;
    menuOpenLayoutLabel.textContent = m.menuOpenLayoutFile;
    menuWorkspaceHeading.textContent = m.menuGroupWorkspace;
    menuWorkspaceDirLabel.textContent = m.menuSetWorkspaceDir;

    btnExportLabel.textContent = m.exportLabel;
    btnImportLabel.textContent = m.importLabel;
    const trashCount = (workspace.trash ?? []).length;
    btnTrashLabel.textContent = trashCount > 0 ? `${m.trashLabel} (${trashCount})` : m.trashLabel;
    btnTrash.title = m.trashModalTitle;
    btnTrash.setAttribute('aria-label', btnTrashLabel.textContent);
    btnPresentLabel.textContent = m.presentF5;
    langBtn.textContent = workspace.locale.toUpperCase();

    tabLeftTreeLabel.textContent = m.tabDecks;
    tabLeftEditorLabel.textContent = m.tabDeckEditor;
    collapseBtn.title = m.collapseSidebar;
    collapseBtn.setAttribute('aria-label', m.collapseSidebar);
    expandBtn.title = m.expandSidebar;
    expandBtn.setAttribute('aria-label', m.expandSidebar);
    railLeftTreeBtn.title = `${m.tabDecks} (.mdx)`;
    railLeftTreeBtn.setAttribute('aria-label', `${m.tabDecks} (.mdx)`);
    railLeftEditorBtn.title = m.tabDeckEditor;
    railLeftEditorBtn.setAttribute('aria-label', m.tabDeckEditor);
    railDocsBtn.title = m.docLinkLabel;
    railDocsBtn.setAttribute('aria-label', m.docLinkLabel);
    const modeLabel = aiStatus.mode === 'vps' ? m.modeOnlineDemo : m.modeLocal;
    docVersionText.textContent = `${m.appVersion} · ${modeLabel}`;
    docLinkBtn.title = m.docLinkLabel;
    docLinkBtn.setAttribute('aria-label', `${m.docLinkLabel} (${m.appVersion} · ${modeLabel})`);
    splitter.setAttribute('aria-label', m.resizeSidebarLabel);

    tabRightTreeLabel.textContent = m.tabLayouts;
    tabRightEditorLabel.textContent = m.tabLayoutEditor;
    rightCollapseBtn.title = m.collapseLayoutsPanel;
    rightCollapseBtn.setAttribute('aria-label', m.collapseLayoutsPanel);
    rightExpandBtn.title = m.expandLayoutsPanel;
    rightExpandBtn.setAttribute('aria-label', m.expandLayoutsPanel);
    railRightTreeBtn.title = `${m.tabLayouts} (.mdl)`;
    railRightTreeBtn.setAttribute('aria-label', `${m.tabLayouts} (.mdl)`);
    railRightEditorBtn.title = m.tabLayoutEditor;
    railRightEditorBtn.setAttribute('aria-label', m.tabLayoutEditor);
    rightSplitter.setAttribute('aria-label', m.resizeLayoutsPanelLabel);
    applyLayoutToSlideBtn.textContent = m.applyLayoutToSlideBtn;

    prevSlideBtn.textContent = m.prevSlide;
    nextSlideBtn.textContent = m.nextSlide;
    fullscreenBtnLabel.textContent = m.presentF5;
    fullscreenBtn.title = m.presentF5;
    fullscreenBtn.setAttribute('aria-label', m.presentF5);

    for (const surface of [leftEditorSurface, rightEditorSurface]) {
      surface.undoBtn.textContent = m.undo;
      surface.redoBtn.textContent = m.redo;
      surface.insertImageBtn.textContent = m.insertImageBtn;
      surface.saveBtn.title = m.saveShortcutTitle;
      surface.saveBtn.setAttribute('aria-label', m.saveShortcutTitle);
    }
    updateSaveButtonStates();

    aiInput.placeholder = m.aiPlaceholder;
    aiInput.setAttribute('aria-label', m.aiPlaceholder);
    aiSendBtn.title = m.aiSendTitle;
    aiSendBtn.setAttribute('aria-label', m.aiSendTitle);
    aiHelpBtn.title = m.aiHelpTitle;
    aiHelpBtn.setAttribute('aria-label', m.aiHelpTitle);
    aiDrawerTitleText.textContent = m.aiDrawerTitle;
    aiClearBtn.textContent = aiServerHistoryAvailable ? m.aiArchiveConversation : m.aiClearChat;
    aiNewConvBtn.textContent = m.aiNewConversation;
    aiConvSelect.setAttribute('aria-label', m.aiConversationsLabel);
    aiStopBtn.textContent = m.aiStop;
    aiModeSelect.setAttribute('aria-label', m.aiModeLabel);
    const modeOptions: ReadonlyArray<readonly [EditorialMode, string]> = [
      ['auto', m.aiModeAuto],
      ['executivo', m.aiModeExecutivo],
      ['didatico', m.aiModeDidatico],
      ['tecnico', m.aiModeTecnico],
      ['pitch', m.aiModePitch],
    ];
    aiModeSelect.replaceChildren();
    for (const [val, label] of modeOptions) {
      const opt = createElement('option', undefined, label);
      opt.value = val;
      if (val === aiEditorialMode) {
        opt.selected = true;
      }
      aiModeSelect.append(opt);
    }
  }

  function renderSlideLayoutSelector(): void {
    const m = getMessages(workspace.locale);
    const activeSlide = compiledDeck.slides[currentSlideIndex];
    const currentLayoutName = activeSlide?.layoutRef ?? compiledDeck.meta.defaultLayout;
    slideLayoutSelect.replaceChildren();

    const scoped = getScopedLayoutsForDeck(workspace, workspace.selectedDeck);

    if (scoped.projectLayouts.length > 0 && scoped.projectFolderName) {
      const projectGroup = createElement('optgroup');
      projectGroup.label = `${m.layoutScopeProjectGroup}: ${scoped.projectFolderName}`;
      for (const name of scoped.projectLayouts) {
        const opt = createElement('option', undefined, name);
        opt.value = name;
        if (name === currentLayoutName) {
          opt.selected = true;
        }
        projectGroup.append(opt);
      }
      slideLayoutSelect.append(projectGroup);

      const defaultGroup = createElement('optgroup');
      defaultGroup.label = LAYOUT_LIBRARY_FOLDER_NAME;
      for (const name of scoped.defaultLayouts) {
        const opt = createElement('option', undefined, name);
        opt.value = name;
        if (name === currentLayoutName) {
          opt.selected = true;
        }
        defaultGroup.append(opt);
      }
      slideLayoutSelect.append(defaultGroup);
    } else {
      for (const name of scoped.defaultLayouts) {
        const opt = createElement('option', undefined, name);
        opt.value = name;
        if (name === currentLayoutName) {
          opt.selected = true;
        }
        slideLayoutSelect.append(opt);
      }
    }

    // Fallback defensivo se o slide atual usar um layout legado de fora do escopo
    if (
      currentLayoutName &&
      !scoped.allAllowed.includes(currentLayoutName) &&
      currentLayoutName in workspace.layoutSources
    ) {
      const fallbackOpt = createElement('option', undefined, currentLayoutName);
      fallbackOpt.value = currentLayoutName;
      fallbackOpt.selected = true;
      slideLayoutSelect.append(fallbackOpt);
    }

    slideLayoutSelect.disabled = compiledDeck.slides.length === 0;
  }

  function renderPaletteSelector(): void {
    const m = getMessages(workspace.locale);
    const activePalette = compiledDeck.meta.palette ?? '';
    paletteSelect.replaceChildren();
    const defaultOpt = createElement(
      'option',
      undefined,
      `${m.deckPalette}: ${m.paletteFromLayout}`,
    );
    defaultOpt.value = '';
    defaultOpt.selected = activePalette === '';
    paletteSelect.append(defaultOpt);

    for (const pal of DECK_PALETTES) {
      const label = workspace.locale === 'pt' ? pal.label.pt : pal.label.en;
      const opt = createElement('option', undefined, `${m.deckPalette}: ${label}`);
      opt.value = pal.id;
      if (pal.id === activePalette) {
        opt.selected = true;
      }
      paletteSelect.append(opt);
    }
  }

  function buildAffectedDecksList(impacts: readonly LayoutReferenceImpact[]): HTMLUListElement {
    const ul = createElement('ul', 'sd-affected-list');
    for (const item of impacts) {
      ul.append(createElement('li', undefined, `${item.deckKey} (${item.matches}×)`));
    }
    return ul;
  }

  function openRenameFolderModal(kind: 'decks' | 'layouts', folder: ExplorerFolder): void {
    const m = getMessages(workspace.locale);
    const form = createElement('form', 'sd-form');
    const nameField = createElement('label', 'sd-field');
    nameField.append(createElement('span', 'sd-field-label', m.newNameLabel));
    const nameInput = createElement('input', 'sd-input');
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.value = folder.name;
    nameField.append(nameInput);

    const errMsg = createElement('p', 'sd-form-error');
    errMsg.hidden = true;

    const actions = createElement('div', 'sd-form-actions');
    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);
    const submitBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.renameConfirmBtn);
    submitBtn.type = 'submit';
    actions.append(cancelBtn, submitBtn);

    form.append(nameField, errMsg, actions);
    form.addEventListener('submit', (event: SubmitEvent) => {
      event.preventDefault();
      const res =
        kind === 'decks'
          ? renameDeckFolder(workspace, folder.id, nameInput.value)
          : renameLayoutFolder(workspace, folder.id, nameInput.value);
      if (!res.ok) {
        if (res.reason === 'SAME_NAME') {
          closeModal();
          return;
        }
        errMsg.textContent = m.renameDuplicateError;
        errMsg.hidden = false;
        nameInput.focus();
        return;
      }
      workspace = res.snapshot;
      recompileCurrentDeck();
      schedulePersist();
      closeModal();
      renderAll();
      showToast(`${m.renameFolderSuccessToast} ${res.newName}`);
    });

    openCustomModal(m.renameFolderModalTitle, [form]);
    nameInput.focus();
    nameInput.select();
  }

  function openRenameDeckModal(deckKey: string, currentFileName: string): void {
    const m = getMessages(workspace.locale);
    const form = createElement('form', 'sd-form');
    const nameField = createElement('label', 'sd-field');
    nameField.append(createElement('span', 'sd-field-label', m.newNameLabel));
    const nameInput = createElement('input', 'sd-input');
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.value = currentFileName.replace(/\.mdx$/i, '');
    nameField.append(nameInput);

    const errMsg = createElement('p', 'sd-form-error');
    errMsg.hidden = true;

    const actions = createElement('div', 'sd-form-actions');
    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);
    const submitBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.renameConfirmBtn);
    submitBtn.type = 'submit';
    actions.append(cancelBtn, submitBtn);

    form.append(nameField, errMsg, actions);
    form.addEventListener('submit', (event: SubmitEvent) => {
      event.preventDefault();
      const res = renameDeck(workspace, deckKey, nameInput.value);
      if (!res.ok) {
        if (res.reason === 'SAME_NAME') {
          closeModal();
          return;
        }
        errMsg.textContent = m.renameDuplicateError;
        errMsg.hidden = false;
        nameInput.focus();
        return;
      }
      workspace = res.snapshot;
      recompileCurrentDeck();
      schedulePersist();
      closeModal();
      renderAll();
      showToast(`${m.renameDeckSuccessToast} ${res.newFileName}`);
    });

    openCustomModal(m.renameDeckModalTitle, [form]);
    nameInput.focus();
    nameInput.select();
  }

  function applyLayoutRenameFinal(
    oldLayoutName: string,
    newLayoutName: string,
    updateReferences: boolean,
  ): void {
    const m = getMessages(workspace.locale);
    const previousSnapshot = workspace;
    const res = renameLayout(workspace, oldLayoutName, newLayoutName, { updateReferences });
    if (!res.ok) {
      return;
    }
    workspace = res.snapshot;
    parsedLayouts = parseAllLayouts(workspace.layoutSources);
    recompileCurrentDeck();
    schedulePersist();
    renderAll();

    if (updateReferences) {
      showToast(
        `${m.renameLayoutSuccessToast} ${res.newName} (${res.updatedDeckCount} apresentação(ões) atualizadas)`,
      );
      return;
    }

    // Última chance de desistência e reversão após renomear sem atualizar referências
    const brokenImpacts = findDecksReferencingLayout(workspace, oldLayoutName);
    if (brokenImpacts.length === 0) {
      showToast(`${m.renameLayoutSuccessToast} ${res.newName}`);
      return;
    }

    const body = createElement(
      'p',
      'sd-panel-copy',
      m.renameLayoutRevertBody
        .replace('{old}', oldLayoutName)
        .replace('{next}', res.newName)
        .replace('{count}', String(brokenImpacts.length)),
    );
    const list = buildAffectedDecksList(brokenImpacts);
    const actions = createElement('div', 'sd-form-actions');

    const keepBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.renameLayoutKeepBrokenBtn);
    keepBtn.type = 'button';
    keepBtn.addEventListener('click', () => {
      closeModal();
      showToast(`${m.renameLayoutSuccessToast} ${res.newName}`);
    });

    const fixNowBtn = createElement('button', 'sd-menu-btn', m.renameLayoutFixNowBtn);
    fixNowBtn.type = 'button';
    fixNowBtn.addEventListener('click', () => {
      const fixed = updateLayoutReferencesInDecks(workspace, oldLayoutName, res.newName);
      workspace = fixed.snapshot;
      recompileCurrentDeck();
      schedulePersist();
      closeModal();
      renderAll();
      showToast(
        `${m.renameLayoutSuccessToast} ${res.newName} (${fixed.updatedDeckCount} apresentação(ões) atualizadas)`,
      );
    });

    const revertBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.renameLayoutRevertNowBtn);
    revertBtn.type = 'button';
    revertBtn.addEventListener('click', () => {
      workspace = previousSnapshot;
      parsedLayouts = parseAllLayouts(workspace.layoutSources);
      recompileCurrentDeck();
      schedulePersist();
      closeModal();
      renderAll();
      showToast(m.renameLayoutRevertedToast);
    });

    actions.append(keepBtn, fixNowBtn, revertBtn);
    openCustomModal(m.renameLayoutRevertTitle, [body, list, actions]);
  }

  function openLayoutUnformattedWarningModal(
    oldLayoutName: string,
    newLayoutName: string,
    impacts: readonly LayoutReferenceImpact[],
  ): void {
    const m = getMessages(workspace.locale);
    const body = createElement(
      'p',
      'sd-panel-copy',
      m.renameLayoutWarnBody
        .replace('{old}', oldLayoutName)
        .replace('{next}', newLayoutName)
        .replace('{count}', String(impacts.length)),
    );
    const list = buildAffectedDecksList(impacts);
    const actions = createElement('div', 'sd-form-actions');

    const giveUpBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.renameLayoutGiveUpBtn);
    giveUpBtn.type = 'button';
    giveUpBtn.addEventListener('click', closeModal);

    const proceedBrokenBtn = createElement(
      'button',
      'sd-menu-btn sd-menu-btn--danger',
      m.renameLayoutProceedBrokenBtn,
    );
    proceedBrokenBtn.type = 'button';
    proceedBrokenBtn.addEventListener('click', () => {
      closeModal();
      applyLayoutRenameFinal(oldLayoutName, newLayoutName, false);
    });

    const updateBtn = createElement(
      'button',
      'sd-menu-btn sd-menu-btn--primary',
      m.renameLayoutBackAndUpdateBtn,
    );
    updateBtn.type = 'button';
    updateBtn.addEventListener('click', () => {
      closeModal();
      applyLayoutRenameFinal(oldLayoutName, newLayoutName, true);
    });

    actions.append(giveUpBtn, proceedBrokenBtn, updateBtn);
    openCustomModal(m.renameLayoutWarnTitle, [body, list, actions]);
  }

  function openRenameLayoutModal(oldLayoutName: string): void {
    const m = getMessages(workspace.locale);
    const form = createElement('form', 'sd-form');
    const nameField = createElement('label', 'sd-field');
    nameField.append(createElement('span', 'sd-field-label', m.newNameLabel));
    const nameInput = createElement('input', 'sd-input');
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.value = oldLayoutName.replace(/\.mdl$/i, '');
    nameField.append(nameInput);

    const errMsg = createElement('p', 'sd-form-error');
    errMsg.hidden = true;

    const actions = createElement('div', 'sd-form-actions');
    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);
    const submitBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.renameConfirmBtn);
    submitBtn.type = 'submit';
    actions.append(cancelBtn, submitBtn);

    form.append(nameField, errMsg, actions);
    form.addEventListener('submit', (event: SubmitEvent) => {
      event.preventDefault();
      const candidateName = ensureExtension(nameInput.value, '.mdl');
      if (candidateName === oldLayoutName) {
        closeModal();
        return;
      }
      if (candidateName in workspace.layoutSources) {
        errMsg.textContent = m.renameDuplicateError;
        errMsg.hidden = false;
        nameInput.focus();
        return;
      }

      const impacts = findDecksReferencingLayout(workspace, oldLayoutName);
      if (impacts.length === 0) {
        closeModal();
        applyLayoutRenameFinal(oldLayoutName, candidateName, false);
        return;
      }

      // Pede autorização ao usuário para atualizar todas as apresentações que usam o layout
      const body = createElement(
        'p',
        'sd-panel-copy',
        m.renameLayoutRefsBody
          .replace('{count}', String(impacts.length))
          .replace('{old}', oldLayoutName)
          .replace('{next}', candidateName),
      );
      const list = buildAffectedDecksList(impacts);
      const stepActions = createElement('div', 'sd-form-actions');

      const stepCancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
      stepCancelBtn.type = 'button';
      stepCancelBtn.addEventListener('click', closeModal);

      const skipBtn = createElement('button', 'sd-menu-btn', m.renameLayoutSkipUpdateBtn);
      skipBtn.type = 'button';
      skipBtn.addEventListener('click', () => {
        openLayoutUnformattedWarningModal(oldLayoutName, candidateName, impacts);
      });

      const updateAllBtn = createElement(
        'button',
        'sd-menu-btn sd-menu-btn--primary',
        m.renameLayoutUpdateAllBtn,
      );
      updateAllBtn.type = 'button';
      updateAllBtn.addEventListener('click', () => {
        closeModal();
        applyLayoutRenameFinal(oldLayoutName, candidateName, true);
      });

      stepActions.append(stepCancelBtn, skipBtn, updateAllBtn);
      openCustomModal(m.renameLayoutRefsTitle, [body, list, stepActions]);
    });

    openCustomModal(m.renameLayoutModalTitle, [form]);
    nameInput.focus();
    nameInput.select();
  }

  function openConfirmDialog(options: {
    readonly title: string;
    readonly body: string;
    readonly confirmLabel: string;
    readonly danger?: boolean;
    readonly onConfirm: () => void;
    readonly onCancel?: () => void;
  }): void {
    const m = getMessages(workspace.locale);
    const p = createElement('p', 'sd-panel-copy', options.body);
    const actions = createElement('div', 'sd-form-actions');

    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', () => {
      closeModal();
      options.onCancel?.();
    });

    const confirmBtn = createElement(
      'button',
      options.danger ? 'sd-menu-btn sd-menu-btn--danger' : 'sd-menu-btn sd-menu-btn--primary',
      options.confirmLabel,
    );
    confirmBtn.type = 'button';
    confirmBtn.addEventListener('click', () => {
      closeModal();
      options.onConfirm();
    });

    actions.append(cancelBtn, confirmBtn);
    openCustomModal(options.title, [p, actions]);
  }

  function confirmMoveDeckToTrash(deckKey: string, fileName: string): void {
    const m = getMessages(workspace.locale);
    openConfirmDialog({
      title: m.confirmDeleteTitle,
      body: m.confirmDeleteDeckBody.replace('{name}', fileName),
      confirmLabel: m.confirmMoveToTrash,
      danger: true,
      onConfirm: () => {
        workspace = moveDeckToTrash(workspace, deckKey);
        currentSlideIndex = 0;
        recompileCurrentDeck();
        schedulePersist();
        renderAll();
        showToast(m.trashMovedToast);
      },
    });
  }

  function confirmMoveFolderToTrash(folder: ExplorerFolder): void {
    const m = getMessages(workspace.locale);
    openConfirmDialog({
      title: m.confirmDeleteTitle,
      body: m.confirmDeleteFolderBody
        .replace('{name}', folder.name)
        .replace('{count}', String(folder.files.length)),
      confirmLabel: m.confirmMoveToTrash,
      danger: true,
      onConfirm: () => {
        workspace = moveFolderToTrash(workspace, folder.id);
        currentSlideIndex = 0;
        recompileCurrentDeck();
        schedulePersist();
        renderAll();
        showToast(m.trashMovedToast);
      },
    });
  }

  function confirmMoveLayoutFolderToTrash(folder: ExplorerFolder): void {
    const m = getMessages(workspace.locale);
    const impactMap = new Map<string, number>();
    for (const layoutName of folder.files) {
      for (const imp of findDecksReferencingLayout(workspace, layoutName)) {
        impactMap.set(imp.deckKey, (impactMap.get(imp.deckKey) ?? 0) + imp.matches);
      }
    }
    const impacts: LayoutReferenceImpact[] = Array.from(impactMap.entries())
      .map(([deckKey, matches]) => ({ deckKey, matches }))
      .sort((a, b) => a.deckKey.localeCompare(b.deckKey));

    const executeMove = (): void => {
      workspace = moveLayoutFolderToTrash(workspace, folder.id);
      parsedLayouts = parseAllLayouts(workspace.layoutSources);
      recompileCurrentDeck();
      schedulePersist();
      renderAll();
      showToast(m.trashMovedToast);
    };

    if (impacts.length === 0) {
      openConfirmDialog({
        title: m.confirmDeleteTitle,
        body: m.confirmDeleteLayoutFolderBody
          .replace('{name}', folder.name)
          .replace('{count}', String(folder.files.length)),
        confirmLabel: m.confirmMoveToTrash,
        danger: true,
        onConfirm: executeMove,
      });
      return;
    }

    const body = createElement(
      'p',
      'sd-panel-copy',
      m.confirmDeleteLayoutFolderInUseBody
        .replace('{name}', folder.name)
        .replace('{count}', String(impacts.length)),
    );
    const list = buildAffectedDecksList(impacts);
    const actions = createElement('div', 'sd-form-actions');

    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);

    const confirmBtn = createElement(
      'button',
      'sd-menu-btn sd-menu-btn--danger',
      m.confirmDeleteLayoutAnywayBtn,
    );
    confirmBtn.type = 'button';
    confirmBtn.addEventListener('click', () => {
      closeModal();
      executeMove();
    });

    actions.append(cancelBtn, confirmBtn);
    openCustomModal(m.confirmDeleteLayoutInUseTitle, [body, list, actions]);
  }

  function confirmDeleteCustomLayout(layoutName: string): void {
    const m = getMessages(workspace.locale);
    const impacts = findDecksReferencingLayout(workspace, layoutName);

    const executeMove = (): void => {
      workspace = moveLayoutToTrash(workspace, layoutName);
      parsedLayouts = parseAllLayouts(workspace.layoutSources);
      recompileCurrentDeck();
      schedulePersist();
      renderAll();
      showToast(m.trashMovedToast);
    };

    if (impacts.length === 0) {
      openConfirmDialog({
        title: m.confirmDeleteTitle,
        body: m.confirmDeleteLayoutBody.replace('{name}', layoutName),
        confirmLabel: m.confirmMoveToTrash,
        danger: true,
        onConfirm: executeMove,
      });
      return;
    }

    const body = createElement(
      'p',
      'sd-panel-copy',
      m.confirmDeleteLayoutInUseBody
        .replace('{name}', layoutName)
        .replace('{count}', String(impacts.length)),
    );
    const list = buildAffectedDecksList(impacts);
    const actions = createElement('div', 'sd-form-actions');

    const cancelBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.cancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);

    const confirmBtn = createElement(
      'button',
      'sd-menu-btn sd-menu-btn--danger',
      m.confirmDeleteLayoutAnywayBtn,
    );
    confirmBtn.type = 'button';
    confirmBtn.addEventListener('click', () => {
      closeModal();
      executeMove();
    });

    actions.append(cancelBtn, confirmBtn);
    openCustomModal(m.confirmDeleteLayoutInUseTitle, [body, list, actions]);
  }

  function openTrashModal(): void {
    const m = getMessages(workspace.locale);
    const items = workspace.trash ?? [];

    if (items.length === 0) {
      openCustomModal(m.trashModalTitle, [createElement('p', 'sd-panel-copy', m.trashEmpty)]);
      return;
    }

    const list = createElement('div', 'sd-trash-list');
    for (const item of items) {
      const row = createElement('div', 'sd-trash-row');
      const info = createElement('div', 'sd-trash-info');

      const titleLine = createElement('div', 'sd-trash-name');
      const displayName =
        item.kind === 'folder' || item.kind === 'layout-folder'
          ? item.folder.name
          : item.kind === 'layout'
            ? item.layoutName
            : item.fileName;
      titleLine.append(
        createIcon(
          item.kind === 'folder' || item.kind === 'layout-folder'
            ? 'folder'
            : item.kind === 'layout'
              ? 'layout-grid'
              : 'file-deck',
          14,
        ),
        document.createTextNode(displayName),
      );

      const when = new Date(item.deletedAt).toLocaleString(
        workspace.locale === 'pt' ? 'pt-BR' : 'en-US',
      );
      const detailText =
        item.kind === 'folder'
          ? `${Object.keys(item.decks).length} .mdx · ${when}`
          : item.kind === 'layout-folder'
            ? `${Object.keys(item.layouts).length} .mdl · ${when}`
            : item.kind === 'layout'
              ? `Layout .mdl · ${when}`
              : `${item.folderName}/ · ${when}`;

      info.append(titleLine, createElement('span', 'sd-trash-meta', detailText));

      const actions = createElement('div', 'sd-trash-actions');
      const restoreBtn = createElement('button', 'sd-menu-btn sd-menu-btn--primary', m.trashRestore);
      restoreBtn.type = 'button';
      restoreBtn.addEventListener('click', () => {
        workspace = restoreFromTrash(workspace, item.id);
        parsedLayouts = parseAllLayouts(workspace.layoutSources);
        if (item.kind !== 'layout' && item.kind !== 'layout-folder') {
          currentSlideIndex = 0;
        }
        recompileCurrentDeck();
        schedulePersist();
        renderAll();
        showToast(m.trashRestoredToast);
        openTrashModal();
      });

      const delForeverBtn = createElement(
        'button',
        'sd-menu-btn sd-menu-btn--danger',
        m.trashDeleteForever,
      );
      delForeverBtn.type = 'button';
      delForeverBtn.addEventListener('click', () => {
        openConfirmDialog({
          title: m.trashDeleteForever,
          body: m.confirmPermanentDeleteBody.replace('{name}', displayName),
          confirmLabel: m.trashDeleteForever,
          danger: true,
          onConfirm: () => {
            workspace = permanentlyDeleteFromTrash(workspace, item.id);
            schedulePersist();
            renderAll();
            showToast(m.trashDeletedForeverToast);
            openTrashModal();
          },
          onCancel: () => openTrashModal(),
        });
      });

      actions.append(restoreBtn, delForeverBtn);
      row.append(info, actions);
      list.append(row);
    }

    const footer = createElement('div', 'sd-trash-footer');
    const emptyBtn = createElement('button', 'sd-menu-btn sd-menu-btn--danger', m.trashEmptyAll);
    emptyBtn.type = 'button';
    emptyBtn.addEventListener('click', () => {
      openConfirmDialog({
        title: m.trashEmptyAll,
        body: m.confirmEmptyTrashBody.replace('{count}', String(items.length)),
        confirmLabel: m.trashEmptyAll,
        danger: true,
        onConfirm: () => {
          workspace = emptyTrash(workspace);
          schedulePersist();
          renderAll();
          showToast(m.trashDeletedForeverToast);
        },
        onCancel: () => openTrashModal(),
      });
    });
    footer.append(emptyBtn);

    openCustomModal(m.trashModalTitle, [list, footer]);
  }

  function customizeBuiltinLayoutNow(builtinLayoutName: string): void {
    const m = getMessages(workspace.locale);
    const currentProjectName =
      getProjectFolderNameForDeck(workspace.selectedDeck) ?? 'personalizados';
    const result = customizeBuiltinLayoutForProject(
      workspace,
      builtinLayoutName,
      currentProjectName,
    );
    if (!result.createdLayoutName) {
      return;
    }
    workspace = result.snapshot;
    parsedLayouts = parseAllLayouts(workspace.layoutSources);

    // Se o slide ativo estava usando esse layout padrão, já vincula à cópia editável do projeto
    const activeSlide = compiledDeck.slides[currentSlideIndex];
    const clonedLayout = parsedLayouts[result.createdLayoutName];
    if (activeSlide && activeSlide.layoutRef === builtinLayoutName && clonedLayout) {
      const currentMdx = workspace.deckSources[workspace.selectedDeck] ?? '';
      const applied = applySlideLayoutChange(currentMdx, currentSlideIndex, clonedLayout);
      const deckKey = `deck:${workspace.selectedDeck}`;
      historyMap.set(deckKey, pushHistory(getFileHistory(deckKey, currentMdx), applied.mdx));
      workspace = {
        ...workspace,
        deckSources: {
          ...workspace.deckSources,
          [workspace.selectedDeck]: applied.mdx,
        },
        selectedLayout: result.createdLayoutName,
      };
      leftEditorDirty = false;
      layoutFollowsSlide = true;
    } else {
      layoutFollowsSlide = false;
    }

    rightEditorDirty = false;
    shellLayout = selectRightTab(shellLayout, 'editor');
    recompileCurrentDeck();
    schedulePersist();
    renderAll();
    showToast(m.customizedLayoutToast.replace('{name}', result.createdLayoutName));
  }

  function renderDecksExplorer(): void {
    const m = getMessages(workspace.locale);
    decksExplorerBody.replaceChildren();

    const toolbar = createElement('div', 'sd-explorer-toolbar sd-explorer-toolbar--icons-only');
    const actionsWrap = createElement('div', 'sd-explorer-actions');

    const addFolderBtn = createElement('button', 'sd-icon-action sd-icon-action--icon-only');
    addFolderBtn.type = 'button';
    addFolderBtn.title = m.addFolderTooltip;
    addFolderBtn.setAttribute('aria-label', m.addFolderTooltip);
    addFolderBtn.append(createIcon('folder-plus', 15));
    addFolderBtn.addEventListener('click', openNewProjectModal);

    const addDeckBtn = createElement('button', 'sd-icon-action sd-icon-action--icon-only');
    addDeckBtn.type = 'button';
    addDeckBtn.title = m.addDeckTooltip;
    addDeckBtn.setAttribute('aria-label', m.addDeckTooltip);
    addDeckBtn.append(createIcon('file-plus', 15));
    addDeckBtn.addEventListener('click', openNewDeckModal);

    actionsWrap.append(addFolderBtn, addDeckBtn);
    toolbar.append(actionsWrap);
    decksExplorerBody.append(toolbar);

    const tree = createElement('ul', 'sd-tree');
    tree.setAttribute('role', 'tree');

    for (const folder of workspace.deckFolders) {
      const li = createElement('li');
      li.setAttribute('role', 'treeitem');
      li.setAttribute('aria-expanded', String(folder.expanded));

      const folderRow = createElement('div', 'sd-tree-row');
      const folderBtn = createElement('button', 'sd-tree-item-btn sd-tree-item-btn--folder');
      folderBtn.type = 'button';
      folderBtn.append(
        createIcon(folder.expanded ? 'folder-open' : 'folder', 15),
        document.createTextNode(folder.name),
      );
      if (folder.pinned) {
        folderBtn.append(createElement('span', 'sd-tree-tag', m.pinnedTag));
      }
      folderBtn.addEventListener('click', () => {
        workspace = {
          ...workspace,
          deckFolders: workspace.deckFolders.map((f) =>
            f.id === folder.id ? { ...f, expanded: !f.expanded } : f,
          ),
        };
        schedulePersist();
        renderDecksExplorer();
      });
      folderBtn.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key === 'F2') {
          event.preventDefault();
          event.stopPropagation();
          openRenameFolderModal('decks', folder);
        }
      });
      folderBtn.addEventListener('contextmenu', (event: MouseEvent) => {
        event.preventDefault();
        openContextMenu(event.clientX, event.clientY, [
          {
            label: m.renameAction,
            onSelect: () => openRenameFolderModal('decks', folder),
          },
          {
            label: m.confirmMoveToTrash,
            danger: true,
            onSelect: () => confirmMoveFolderToTrash(folder),
          },
        ]);
      });
      folderRow.append(folderBtn);

      const delFolderBtn = createElement('button', 'sd-tree-delete-btn', '×');
      delFolderBtn.type = 'button';
      delFolderBtn.title = `${m.deleteLabel} ${folder.name}`;
      delFolderBtn.setAttribute('aria-label', `${m.deleteLabel} ${folder.name}`);
      delFolderBtn.addEventListener('click', (event: MouseEvent) => {
        event.stopPropagation();
        confirmMoveFolderToTrash(folder);
      });
      folderRow.append(delFolderBtn);

      const childrenList = createElement('ul', 'sd-tree-children');
      childrenList.setAttribute('role', 'group');
      childrenList.hidden = !folder.expanded;

      for (const fileName of folder.files) {
        const key = `${folder.name}/${fileName}`;
        const fileItem = createElement('li');
        fileItem.setAttribute('role', 'treeitem');

        const isSelected = workspace.selectedDeck === key;
        const row = createElement('div', 'sd-tree-row');
        const fileBtn = createElement(
          'button',
          isSelected ? 'sd-tree-item-btn sd-tree-item-btn--active' : 'sd-tree-item-btn',
        );
        fileBtn.type = 'button';
        fileBtn.append(createIcon('file-deck', 14), document.createTextNode(fileName));
        fileBtn.addEventListener('click', () => {
          leftEditorDirty = false;
          workspace = { ...workspace, selectedDeck: key };
          currentSlideIndex = 0;
          selectedStageQuadId = null;
          layoutFollowsSlide = true;
          leftEditorSurface.clearHighlight();
          rightEditorSurface.clearHighlight();
          recompileCurrentDeck();
          schedulePersist();
          renderAll();
        });

        fileBtn.addEventListener('dblclick', () => {
          shellLayout = selectLeftTab(shellLayout, 'editor');
          renderLayout();
          renderLeftEditorPane();
        });

        fileBtn.addEventListener('keydown', (event: KeyboardEvent) => {
          if (event.key === 'F2') {
            event.preventDefault();
            event.stopPropagation();
            openRenameDeckModal(key, fileName);
          }
        });

        fileBtn.addEventListener('contextmenu', (event: MouseEvent) => {
          event.preventDefault();
          openContextMenu(event.clientX, event.clientY, [
            {
              label: m.renameAction,
              onSelect: () => openRenameDeckModal(key, fileName),
            },
            {
              label: m.moveDeckAction,
              onSelect: () => openMoveDeckModal(key, fileName),
            },
            {
              label: m.confirmMoveToTrash,
              danger: true,
              onSelect: () => confirmMoveDeckToTrash(key, fileName),
            },
          ]);
        });

        row.append(fileBtn);

        const delBtn = createElement('button', 'sd-tree-delete-btn', '×');
        delBtn.type = 'button';
        delBtn.title = `${m.deleteLabel} ${fileName}`;
        delBtn.setAttribute('aria-label', `${m.deleteLabel} ${fileName}`);
        delBtn.addEventListener('click', (event: MouseEvent) => {
          event.stopPropagation();
          confirmMoveDeckToTrash(key, fileName);
        });
        row.append(delBtn);

        fileItem.append(row);
        childrenList.append(fileItem);
      }

      li.append(folderRow, childrenList);
      tree.append(li);
    }

    decksExplorerBody.append(tree);
  }

  function renderLayoutsExplorer(): void {
    const m = getMessages(workspace.locale);
    layoutsExplorerBody.replaceChildren();

    const importBar = createElement('div', 'sd-layouts-import-bar');
    const importBtn = createElement(
      'button',
      'sd-menu-btn sd-menu-btn--subtle sd-layouts-import-btn',
    );
    importBtn.type = 'button';
    importBtn.append(createIcon('download', 13), document.createTextNode(m.importLayoutsFromProjectBtn));
    importBtn.addEventListener('click', openImportLayoutsFromProjectModal);

    const addLayoutBtn = createElement('button', 'sd-icon-action sd-icon-action--icon-only');
    addLayoutBtn.type = 'button';
    addLayoutBtn.title = m.addLayoutTooltip;
    addLayoutBtn.setAttribute('aria-label', m.addLayoutTooltip);
    addLayoutBtn.append(createIcon('file-plus', 15));
    addLayoutBtn.addEventListener('click', openNewLayoutModal);

    importBar.append(importBtn, addLayoutBtn);
    layoutsExplorerBody.append(importBar);

    const tree = createElement('ul', 'sd-tree');
    tree.setAttribute('role', 'tree');

    // Escopo da árvore direita: APENAS pasta do projeto atual + Layouts SimpleDecks (padrão)
    const currentProjectName = getProjectFolderNameForDeck(workspace.selectedDeck);
    const projectLayoutFolder = currentProjectName
      ? findProjectLayoutFolder(workspace, currentProjectName)
      : null;
    const defaultLayoutFolder = workspace.layoutFolders.find(
      (f) => f.id === LAYOUT_LIBRARY_FOLDER_ID,
    );

    const appendLayoutFolderNode = (
      folder: ExplorerFolder,
      isDefaultLibrary: boolean,
      isVirtualEmptyProject = false,
    ): void => {
      const li = createElement('li');
      li.setAttribute('role', 'treeitem');
      li.setAttribute('aria-expanded', String(folder.expanded));

      const folderRow = createElement('div', 'sd-tree-row');
      const folderBtn = createElement('button', 'sd-tree-item-btn sd-tree-item-btn--folder');
      folderBtn.type = 'button';
      folderBtn.append(
        createIcon(folder.expanded ? 'folder-open' : 'folder', 15),
        document.createTextNode(folder.name),
      );
      if (isDefaultLibrary) {
        folderBtn.append(createElement('span', 'sd-tree-tag', m.defaultTag));
      } else {
        folderBtn.append(createElement('span', 'sd-tree-tag', m.layoutScopeProjectGroup.toLowerCase()));
      }

      if (!isVirtualEmptyProject) {
        folderBtn.addEventListener('click', () => {
          workspace = {
            ...workspace,
            layoutFolders: workspace.layoutFolders.map((f) =>
              f.id === folder.id ? { ...f, expanded: !f.expanded } : f,
            ),
          };
          schedulePersist();
          renderLayoutsExplorer();
        });
      }

      if (!isDefaultLibrary && !isVirtualEmptyProject) {
        folderBtn.addEventListener('keydown', (event: KeyboardEvent) => {
          if (event.key === 'F2') {
            event.preventDefault();
            event.stopPropagation();
            openRenameFolderModal('layouts', folder);
          }
        });
        folderBtn.addEventListener('contextmenu', (event: MouseEvent) => {
          event.preventDefault();
          openContextMenu(event.clientX, event.clientY, [
            {
              label: m.renameAction,
              onSelect: () => openRenameFolderModal('layouts', folder),
            },
            {
              label: m.confirmMoveToTrash,
              danger: true,
              onSelect: () => confirmMoveLayoutFolderToTrash(folder),
            },
          ]);
        });
      }
      folderRow.append(folderBtn);

      if (!isDefaultLibrary && !isVirtualEmptyProject) {
        const delFolderBtn = createElement('button', 'sd-tree-delete-btn', '×');
        delFolderBtn.type = 'button';
        delFolderBtn.title = `${m.deleteLabel} ${folder.name}`;
        delFolderBtn.setAttribute('aria-label', `${m.deleteLabel} ${folder.name}`);
        delFolderBtn.addEventListener('click', (event: MouseEvent) => {
          event.stopPropagation();
          confirmMoveLayoutFolderToTrash(folder);
        });
        folderRow.append(delFolderBtn);
      }

      const childrenList = createElement('ul', 'sd-tree-children');
      childrenList.setAttribute('role', 'group');
      childrenList.hidden = !folder.expanded;

      const validFiles = folder.files.filter((fileName) => fileName in workspace.layoutSources);
      if (validFiles.length === 0 && !isDefaultLibrary) {
        childrenList.append(createElement('p', 'sd-tree-empty-hint', m.projectLayoutsEmptyHint));
      }

      for (const fileName of validFiles) {
        const fileItem = createElement('li');
        fileItem.setAttribute('role', 'treeitem');
        const isSelected = workspace.selectedLayout === fileName;
        const isBuiltin = isBuiltinLayout(fileName);

        const row = createElement('div', 'sd-tree-row');
        const fileBtn = createElement(
          'button',
          isSelected ? 'sd-tree-item-btn sd-tree-item-btn--active' : 'sd-tree-item-btn',
        );
        fileBtn.type = 'button';
        fileBtn.append(createIcon('layout-grid', 14), document.createTextNode(fileName));
        fileBtn.addEventListener('click', () => {
          rightEditorDirty = false;
          workspace = { ...workspace, selectedLayout: fileName };
          layoutFollowsSlide = false;
          rightEditorSurface.clearHighlight();
          schedulePersist();
          renderLayoutsExplorer();
          renderRightEditorPane();
        });

        fileBtn.addEventListener('dblclick', () => {
          shellLayout = selectRightTab(shellLayout, 'editor');
          renderLayout();
          renderRightEditorPane();
        });

        fileBtn.addEventListener('keydown', (event: KeyboardEvent) => {
          if (event.key === 'F2' && !isBuiltin) {
            event.preventDefault();
            event.stopPropagation();
            openRenameLayoutModal(fileName);
          }
        });

        fileBtn.addEventListener('contextmenu', (event: MouseEvent) => {
          event.preventDefault();
          if (isBuiltin) {
            openContextMenu(event.clientX, event.clientY, [
              {
                label: m.customizeLayoutInProjectBtn,
                onSelect: () => customizeBuiltinLayoutNow(fileName),
              },
              {
                label: m.applyLayoutToSlideBtn,
                onSelect: () => applyLayoutToActiveSlide(fileName),
              },
            ]);
          } else {
            openContextMenu(event.clientX, event.clientY, [
              {
                label: m.applyLayoutToSlideBtn,
                onSelect: () => applyLayoutToActiveSlide(fileName),
              },
              {
                label: m.renameAction,
                onSelect: () => openRenameLayoutModal(fileName),
              },
              {
                label: m.confirmMoveToTrash,
                danger: true,
                onSelect: () => confirmDeleteCustomLayout(fileName),
              },
            ]);
          }
        });

        row.append(fileBtn);

        if (!isBuiltin) {
          const delBtn = createElement('button', 'sd-tree-delete-btn', '×');
          delBtn.type = 'button';
          delBtn.title = `${m.deleteLabel} ${fileName}`;
          delBtn.setAttribute('aria-label', `${m.deleteLabel} ${fileName}`);
          delBtn.addEventListener('click', (event: MouseEvent) => {
            event.stopPropagation();
            confirmDeleteCustomLayout(fileName);
          });
          row.append(delBtn);
        }

        fileItem.append(row);
        childrenList.append(fileItem);
      }

      li.append(folderRow, childrenList);
      tree.append(li);
    };

    if (currentProjectName) {
      if (projectLayoutFolder) {
        appendLayoutFolderNode(projectLayoutFolder, false);
      } else {
        appendLayoutFolderNode(
          {
            id: `virtual-project-${currentProjectName}`,
            name: currentProjectName,
            expanded: true,
            files: [],
          },
          false,
          true,
        );
      }
    }

    if (defaultLayoutFolder) {
      appendLayoutFolderNode(defaultLayoutFolder, true);
    }

    layoutsExplorerBody.append(tree);
    renderLayoutMiniPreview();
  }

  function renderLayoutMiniPreview(): void {
    if (disconnectLayoutPreviewScaler) {
      disconnectLayoutPreviewScaler();
      disconnectLayoutPreviewScaler = null;
    }

    const m = getMessages(workspace.locale);
    const layoutName = workspace.selectedLayout;
    const selectedLsd = parsedLayouts[layoutName] ?? getFallbackLayout();
    const dims = getVirtualSlideDimensions(compiledDeck.meta.aspectRatio);
    const quadCount = Object.keys(selectedLsd.quadrilaterals).length;

    layoutPreviewName.textContent = selectedLsd.name;
    layoutPreviewName.title = selectedLsd.name;
    layoutPreviewMeta.textContent = `${selectedLsd.numCols}×${selectedLsd.numRows} · ${quadCount} ${m.layoutPreviewBlocksLabel}`;

    const card = matchingLayoutCard(layoutName, workspace.layoutSources[layoutName]);
    if (card) {
      layoutPreviewDesc.textContent = card.guidance[workspace.locale];
      layoutPreviewDesc.hidden = false;
    } else {
      layoutPreviewDesc.hidden = true;
    }

    layoutPreviewFrame.classList.toggle(
      'sd-layout-mini-frame--4x3',
      compiledDeck.meta.aspectRatio === '4:3',
    );
    const previewCanvas = renderLayoutPreviewToElement(selectedLsd, compiledDeck.meta);
    layoutPreviewFrame.replaceChildren(previewCanvas);
    if (!layoutsTreePane.hidden) {
      disconnectLayoutPreviewScaler = attachStageScaler(
        layoutPreviewFrame,
        previewCanvas,
        dims.width,
        dims.height,
      );
    }

    const activeSlide = compiledDeck.slides[currentSlideIndex];
    const isAlreadyActive = Boolean(activeSlide) && activeSlide!.layoutRef === selectedLsd.name;
    const hasSlide = compiledDeck.slides.length > 0;
    layoutPreviewApplyBtn.disabled = !hasSlide || isAlreadyActive;
    layoutPreviewApplyBtn.textContent = isAlreadyActive
      ? m.layoutPreviewInUse
      : m.applyLayoutToSlideBtn;
    layoutPreviewApplyBtn.className = isAlreadyActive
      ? 'sd-menu-btn sd-menu-btn--subtle'
      : 'sd-menu-btn sd-menu-btn--primary';

    const builtin = isBuiltinLayout(selectedLsd.name);
    layoutPreviewEditBtn.textContent = builtin
      ? m.layoutPreviewCustomizeBtn
      : m.layoutPreviewEditBtn;
  }

  function updateSaveButtonStates(): void {
    const m = getMessages(workspace.locale);
    leftEditorSurface.saveBtn.textContent = leftEditorDirty ? m.save : m.savedBadge;
    leftEditorSurface.saveBtn.className = leftEditorDirty
      ? 'sd-menu-btn sd-menu-btn--primary'
      : 'sd-menu-btn sd-menu-btn--subtle';

    rightEditorSurface.saveBtn.textContent = rightEditorDirty ? m.save : m.savedBadge;
    rightEditorSurface.saveBtn.className = rightEditorDirty
      ? 'sd-menu-btn sd-menu-btn--primary'
      : 'sd-menu-btn sd-menu-btn--subtle';
  }

  function saveLeftEditorNow(): void {
    if (leftEditorDebounceTimer !== undefined) {
      clearTimeout(leftEditorDebounceTimer);
      leftEditorDebounceTimer = undefined;
    }
    if (persistTimer !== undefined) {
      clearTimeout(persistTimer);
      persistTimer = undefined;
    }
    commitLeftDeckContent(leftEditorSurface.textarea.value, true);
    leftEditorDirty = false;
    updateSaveButtonStates();
    void saveWorkspace(workspace, storeAdapter).then(() => {
      showToast(getMessages(workspace.locale).savedLocally);
    });
  }

  function saveRightEditorNow(): void {
    if (isBuiltinLayout(workspace.selectedLayout)) {
      return;
    }
    if (rightEditorDebounceTimer !== undefined) {
      clearTimeout(rightEditorDebounceTimer);
      rightEditorDebounceTimer = undefined;
    }
    if (persistTimer !== undefined) {
      clearTimeout(persistTimer);
      persistTimer = undefined;
    }
    commitRightLayoutContent(rightEditorSurface.textarea.value, true);
    rightEditorDirty = false;
    updateSaveButtonStates();
    void saveWorkspace(workspace, storeAdapter).then(() => {
      showToast(getMessages(workspace.locale).savedLocally);
    });
  }

  function renderLeftEditorPane(): void {
    const m = getMessages(workspace.locale);
    const content = workspace.deckSources[workspace.selectedDeck] ?? '';
    const fileKey = `deck:${workspace.selectedDeck}`;
    leftEditorSurface.titleEl.textContent = workspace.selectedDeck;
    leftEditorSurface.setReadOnly(false);
    leftEditorSurface.setValue(content);

    const history = getFileHistory(fileKey, content);
    leftEditorSurface.undoBtn.disabled = !canUndo(history);
    leftEditorSurface.redoBtn.disabled = !canRedo(history);
    updateSaveButtonStates();

    leftEditorSurface.renderDiagnostics(compiledDeck.diagnostics, {
      zeroLabel: m.diagnosticsZero,
      countLabel: m.diagnosticsCount,
    });
  }

  function renderRightEditorPane(): void {
    const m = getMessages(workspace.locale);
    const layoutName = workspace.selectedLayout;
    const content = workspace.layoutSources[layoutName] ?? '';
    const fileKey = `layout:${layoutName}`;
    const builtin = isBuiltinLayout(layoutName);
    const activeSlide = compiledDeck.slides[currentSlideIndex];

    rightEditorSurface.titleEl.textContent = layoutName;
    rightEditorSurface.setValue(content);
    rightEditorSurface.setReadOnly(
      builtin,
      m.builtinLayoutReadOnlyNotice,
      m.customizeLayoutInProjectBtn,
    );

    const isDifferentFromSlide =
      Boolean(activeSlide) && activeSlide!.layoutRef !== layoutName && layoutName in parsedLayouts;
    applyLayoutToSlideBtn.hidden = !isDifferentFromSlide;

    const history = getFileHistory(fileKey, content);
    rightEditorSurface.undoBtn.disabled = builtin || !canUndo(history);
    rightEditorSurface.redoBtn.disabled = builtin || !canRedo(history);
    updateSaveButtonStates();

    rightEditorSurface.renderDiagnostics(parsedLayouts[layoutName]?.diagnostics ?? [], {
      zeroLabel: m.diagnosticsZero,
      countLabel: m.diagnosticsCount,
    });
  }

  function renderLayout(): void {
    const leftCollapsed = shellLayout.leftCollapsed;
    const effectiveLeftWidth = getEffectiveLeftSidebarWidth(shellLayout);
    sidebar.classList.toggle('sd-sidebar--collapsed', leftCollapsed);
    sidebar.style.setProperty('--sd-sidebar-width', `${effectiveLeftWidth}px`);

    splitter.classList.toggle('sd-splitter--disabled', leftCollapsed);
    splitter.setAttribute('aria-disabled', String(leftCollapsed));
    splitter.setAttribute('aria-valuenow', String(shellLayout.leftWidth));
    splitter.tabIndex = leftCollapsed ? -1 : 0;

    const isLeftTree = shellLayout.leftTab === 'tree';
    tabLeftTree.setAttribute('aria-selected', String(isLeftTree));
    tabLeftEditor.setAttribute('aria-selected', String(!isLeftTree));
    railLeftTreeBtn.classList.toggle('sd-rail-btn--active', isLeftTree);
    railLeftEditorBtn.classList.toggle('sd-rail-btn--active', !isLeftTree);
    decksExplorerBody.hidden = leftCollapsed || !isLeftTree;
    leftEditorSurface.root.hidden = leftCollapsed || isLeftTree;

    const rightCollapsed = shellLayout.rightCollapsed;
    const effectiveRightWidth = getEffectiveRightSidebarWidth(shellLayout);
    rightSidebar.classList.toggle('sd-editor-sidebar--collapsed', rightCollapsed);
    rightSidebar.style.setProperty('--sd-editor-width', `${effectiveRightWidth}px`);

    rightSplitter.classList.toggle('sd-splitter--disabled', rightCollapsed);
    rightSplitter.setAttribute('aria-disabled', String(rightCollapsed));
    rightSplitter.setAttribute('aria-valuenow', String(shellLayout.rightWidth));
    rightSplitter.tabIndex = rightCollapsed ? -1 : 0;

    const isRightTree = shellLayout.rightTab === 'tree';
    tabRightTree.setAttribute('aria-selected', String(isRightTree));
    tabRightEditor.setAttribute('aria-selected', String(!isRightTree));
    railRightTreeBtn.classList.toggle('sd-rail-btn--active', isRightTree);
    railRightEditorBtn.classList.toggle('sd-rail-btn--active', !isRightTree);
    layoutsTreePane.hidden = rightCollapsed || !isRightTree;
    rightEditorSurface.root.hidden = rightCollapsed || isRightTree;
  }

  function applyStageQuadSelectionVisual(): void {
    const quads = stageRatioBox.querySelectorAll<HTMLElement>('.sd-slide-quad');
    for (const q of quads) {
      q.classList.toggle(
        'sd-slide-quad--selected',
        selectedStageQuadId !== null && q.dataset['quadId'] === selectedStageQuadId,
      );
    }
  }

  function syncEditorsToStageQuad(quadId: string): void {
    const m = getMessages(workspace.locale);
    const activeSlide = compiledDeck.slides[currentSlideIndex];
    if (!activeSlide) {
      return;
    }

    // Opção A: só destaca nos editores que já estiverem abertos/visíveis (nunca abre abas sozinho)
    if (isLeftEditorVisible(shellLayout)) {
      const mdxSource =
        leftEditorSurface.textarea.value.length > 0
          ? leftEditorSurface.textarea.value
          : (workspace.deckSources[workspace.selectedDeck] ?? '');
      const match = locateMdxBlockRange(mdxSource, currentSlideIndex, quadId);
      const lineSpan =
        match.endLine > match.startLine
          ? `L${match.startLine}–L${match.endLine}`
          : `L${match.startLine}`;
      const label = match.found
        ? `:: ${quadId} · ${lineSpan}`
        : m.sourceSyncNotDeclaredHint.replace('{id}', quadId);
      leftEditorSurface.revealRange(match, label);
    }

    if (isRightEditorVisible(shellLayout)) {
      if (
        activeSlide.layoutRef in workspace.layoutSources &&
        workspace.selectedLayout !== activeSlide.layoutRef
      ) {
        workspace = { ...workspace, selectedLayout: activeSlide.layoutRef };
        layoutFollowsSlide = true;
        rightEditorDirty = false;
        renderRightEditorPane();
        renderLayoutsExplorer();
      }
      const mdlSource =
        rightEditorSurface.textarea.value.length > 0
          ? rightEditorSurface.textarea.value
          : (workspace.layoutSources[workspace.selectedLayout] ?? '');
      const match = locateMdlQuadRange(mdlSource, quadId);
      const lineSpan =
        match.endLine > match.startLine
          ? `L${match.startLine}–L${match.endLine}`
          : `L${match.startLine}`;
      const label = `${quadId} · ${lineSpan}`;
      rightEditorSurface.revealRange(match, label);
    }
  }

  function renderStage(): void {
    if (disconnectStageScaler) {
      disconnectStageScaler();
      disconnectStageScaler = null;
    }

    const m = getMessages(workspace.locale);
    const fallbackLayout = getFallbackLayout();
    const dims = getVirtualSlideDimensions(compiledDeck.meta.aspectRatio);
    stageRatioBox.classList.toggle(
      'sd-stage-ratio-box--4x3',
      compiledDeck.meta.aspectRatio === '4:3',
    );

    prevSlideBtn.hidden = false;
    nextSlideBtn.hidden = false;
    fullscreenBtn.hidden = false;
    slideLayoutSelect.hidden = false;
    layoutChip.hidden = true;

    const total = compiledDeck.slides.length;
    const slide = compiledDeck.slides[currentSlideIndex];
    if (!slide) {
      stageRatioBox.replaceChildren(createElement('p', 'sd-panel-copy', m.emptyDeck));
      slideCounter.textContent = '0 / 0';
      slideLayoutSelect.hidden = true;
      layoutChip.hidden = false;
      layoutChip.textContent = `default_layout: ${compiledDeck.meta.defaultLayout}`;
      adaptLayoutBtn.hidden = true;
      fitSlideBtn.hidden = true;
      prevSlideBtn.disabled = true;
      nextSlideBtn.disabled = true;
      return;
    }

    const resolvedLayout = parsedLayouts[slide.layoutRef] ?? fallbackLayout;
    const canvas = renderSlideToElement({
      slide,
      layout: resolvedLayout,
      meta: compiledDeck.meta,
    });
    stageRatioBox.replaceChildren(canvas);
    disconnectStageScaler = attachStageScaler(stageRatioBox, canvas, dims.width, dims.height);
    applyStageQuadSelectionVisual();

    slideCounter.textContent = `Slide ${currentSlideIndex + 1} / ${total}`;
    layoutChip.textContent = `${slide.layoutRef} · ${slide.layoutSource}`;
    const slideOrphans = compiledDeck.diagnostics.filter(
      (d) => d.code === 'ORPHAN_BLOCK' && d.slideIndex === currentSlideIndex,
    );
    if (slideOrphans.length > 0) {
      adaptLayoutBtn.textContent = `${m.adaptOrphanBlocks} (${slideOrphans.length})`;
      adaptLayoutBtn.hidden = false;
    } else {
      adaptLayoutBtn.hidden = true;
    }

    const fitIssues = evaluateSlideFit(slide, resolvedLayout, compiledDeck.meta.aspectRatio).filter(
      (i) => i.status === 'overflow',
    );
    if (fitIssues.length > 0) {
      fitSlideBtn.textContent = `${m.fitSlideBtn} (${fitIssues.length})`;
      fitSlideBtn.title = fitIssues
        .map((i) => `:: ${i.quadId} (${Math.round(i.occupancyRatio * 100)}%) — ${i.suggestion}`)
        .join('\n');
      fitSlideBtn.hidden = false;
    } else {
      fitSlideBtn.hidden = true;
    }
    prevSlideBtn.disabled = currentSlideIndex <= 0;
    nextSlideBtn.disabled = currentSlideIndex >= total - 1;
    renderSlideLayoutSelector();
  }

  function renderAll(): void {
    applyStaticStrings();
    renderSlideLayoutSelector();
    renderPaletteSelector();
    renderLayout();
    renderDecksExplorer();
    renderLayoutsExplorer();
    renderLeftEditorPane();
    renderRightEditorPane();
    renderStage();
  }

  function commitLeftDeckContent(nextContent: string, recordUndo = true): void {
    const fileKey = `deck:${workspace.selectedDeck}`;
    if (recordUndo) {
      const currentStored = workspace.deckSources[workspace.selectedDeck] ?? '';
      const baseHistory = getFileHistory(fileKey, currentStored);
      historyMap.set(fileKey, pushHistory(baseHistory, nextContent));
    }

    workspace = {
      ...workspace,
      deckSources: {
        ...workspace.deckSources,
        [workspace.selectedDeck]: nextContent,
      },
    };
    recompileCurrentDeck();
    schedulePersist();
    renderSlideLayoutSelector();
    renderPaletteSelector();
    renderLeftEditorPane();
    renderRightEditorPane();
    renderStage();
  }

  function commitRightLayoutContent(nextContent: string, recordUndo = true): void {
    if (isBuiltinLayout(workspace.selectedLayout)) {
      return;
    }
    const fileKey = `layout:${workspace.selectedLayout}`;
    if (recordUndo) {
      const currentStored = workspace.layoutSources[workspace.selectedLayout] ?? '';
      const baseHistory = getFileHistory(fileKey, currentStored);
      historyMap.set(fileKey, pushHistory(baseHistory, nextContent));
    }

    workspace = {
      ...workspace,
      layoutSources: {
        ...workspace.layoutSources,
        [workspace.selectedLayout]: nextContent,
      },
    };
    parsedLayouts = parseAllLayouts(workspace.layoutSources);
    recompileCurrentDeck();
    schedulePersist();
    renderSlideLayoutSelector();
    renderRightEditorPane();
    renderStage();
  }

  function launchFullscreenPresentation(): void {
    if (activePresentation || compiledDeck.slides.length === 0) {
      return;
    }
    activePresentation = startPresentation({
      deck: compiledDeck,
      layouts: parsedLayouts,
      fallbackLayout: getFallbackLayout(),
      initialSlideIndex: currentSlideIndex,
      onSlideChange: (newIndex) => {
        currentSlideIndex = newIndex;
        if (layoutFollowsSlide) {
          syncSelectedLayoutWithActiveSlide();
        }
        renderStage();
        renderRightEditorPane();
      },
      onExit: () => {
        activePresentation = null;
        renderStage();
      },
    });
  }

  /* ------------------------------------------------------------------------
     Eventos
     ------------------------------------------------------------------------ */
  function handleSelectLeftTab(tab: SidebarPanelTabId): void {
    shellLayout = selectLeftTab(shellLayout, tab);
    renderLayout();
    if (tab === 'tree') {
      renderDecksExplorer();
    } else {
      renderLeftEditorPane();
    }
  }

  function handleSelectRightTab(tab: SidebarPanelTabId): void {
    shellLayout = selectRightTab(shellLayout, tab);
    if (tab === 'editor' && layoutFollowsSlide) {
      syncSelectedLayoutWithActiveSlide();
    }
    renderLayout();
    if (tab === 'tree') {
      renderLayoutsExplorer();
    } else {
      renderRightEditorPane();
    }
  }

  tabLeftTree.addEventListener('click', () => handleSelectLeftTab('tree'));
  tabLeftEditor.addEventListener('click', () => handleSelectLeftTab('editor'));
  railLeftTreeBtn.addEventListener('click', () => handleSelectLeftTab('tree'));
  railLeftEditorBtn.addEventListener('click', () => handleSelectLeftTab('editor'));

  collapseBtn.addEventListener('click', () => {
    shellLayout = toggleLeftSidebarCollapsed(shellLayout);
    renderLayout();
  });

  expandBtn.addEventListener('click', () => {
    shellLayout = toggleLeftSidebarCollapsed(shellLayout);
    renderLayout();
  });

  tabRightTree.addEventListener('click', () => handleSelectRightTab('tree'));
  tabRightEditor.addEventListener('click', () => handleSelectRightTab('editor'));
  railRightTreeBtn.addEventListener('click', () => handleSelectRightTab('tree'));
  railRightEditorBtn.addEventListener('click', () => handleSelectRightTab('editor'));

  rightCollapseBtn.addEventListener('click', () => {
    shellLayout = toggleRightSidebarCollapsed(shellLayout);
    renderLayout();
  });

  rightExpandBtn.addEventListener('click', () => {
    shellLayout = toggleRightSidebarCollapsed(shellLayout);
    renderLayout();
    if (!shellLayout.rightCollapsed) {
      renderLayoutsExplorer();
      renderRightEditorPane();
    }
  });

  layoutPreviewApplyBtn.addEventListener('click', () => {
    applyLayoutToActiveSlide(workspace.selectedLayout);
  });

  layoutPreviewEditBtn.addEventListener('click', () => {
    if (isBuiltinLayout(workspace.selectedLayout)) {
      customizeBuiltinLayoutNow(workspace.selectedLayout);
    } else {
      handleSelectRightTab('editor');
    }
  });

  rightEditorSurface.customizeBtn.addEventListener('click', () => {
    if (isBuiltinLayout(workspace.selectedLayout)) {
      customizeBuiltinLayoutNow(workspace.selectedLayout);
    }
  });

  applyLayoutToSlideBtn.addEventListener('click', () => {
    applyLayoutToActiveSlide(workspace.selectedLayout);
  });

  // Click-to-Source no palco central (Opção A: sincroniza apenas editores abertos)
  stageRatioBox.addEventListener('click', (event: MouseEvent) => {
    const targetEl = event.target as HTMLElement | null;
    if (targetEl?.closest('a')) {
      return;
    }
    const quadEl = targetEl?.closest<HTMLElement>('.sd-slide-quad');
    const quadId = quadEl?.dataset['quadId'] ?? null;
    if (!quadId) {
      selectedStageQuadId = null;
      applyStageQuadSelectionVisual();
      leftEditorSurface.clearHighlight();
      rightEditorSurface.clearHighlight();
      return;
    }
    selectedStageQuadId = quadId;
    applyStageQuadSelectionVisual();
    syncEditorsToStageQuad(quadId);
  });

  function closeFileMenu(): void {
    fileMenuPanel.hidden = true;
    btnFileMenu.setAttribute('aria-expanded', 'false');
    btnFileMenu.classList.remove('sd-menu-btn--active');
  }

  function toggleFileMenu(): void {
    const willOpen = fileMenuPanel.hidden;
    fileMenuPanel.hidden = !willOpen;
    btnFileMenu.setAttribute('aria-expanded', String(willOpen));
    btnFileMenu.classList.toggle('sd-menu-btn--active', willOpen);
  }

  btnFileMenu.addEventListener('click', (event: MouseEvent) => {
    event.stopPropagation();
    toggleFileMenu();
  });

  document.addEventListener('click', (event: MouseEvent) => {
    if (!fileMenuPanel.hidden && !fileMenuWrap.contains(event.target as Node)) {
      closeFileMenu();
    }
  });

  document.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !fileMenuPanel.hidden) {
      closeFileMenu();
      btnFileMenu.focus();
    }
  });

  function handleImportedFile(file: File, closeActiveModal: boolean): void {
    const m = getMessages(workspace.locale);
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.zip')) {
      void file
        .arrayBuffer()
        .then((buf) => importSimpleDeckZip(new Uint8Array(buf)))
        .then(async (imported) => {
          const uploadSummary = await uploadImportedAssets(
            imported.assets,
            async (assetName, bytes) => {
              const fileBaseName = assetName.split('/').pop() ?? assetName;
              const res = await fetch(
                `/api/assets/upload?name=${encodeURIComponent(fileBaseName)}`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/octet-stream' },
                  body: bytes.slice().buffer,
                },
              );
              if (!res.ok) {
                return null;
              }
              const data = (await res.json()) as { assetPath?: string };
              return typeof data.assetPath === 'string' ? data.assetPath : null;
            },
          );

          const rewrittenDeck = rewriteAssetReferences(
            imported.deckSource,
            uploadSummary.pathMap,
          );
          const rewrittenLayouts: Record<string, string> = {};
          for (const [layoutName, layoutSource] of Object.entries(imported.layouts)) {
            rewrittenLayouts[layoutName] = rewriteAssetReferences(
              layoutSource,
              uploadSummary.pathMap,
            );
          }

          const deckFileName = `${imported.manifest.name.replace(/\.mdx$/i, '')}.mdx`;
          workspace = importExternalFolder(
            workspace,
            'importados',
            { [deckFileName]: rewrittenDeck },
            rewrittenLayouts,
          );
          parsedLayouts = parseAllLayouts(workspace.layoutSources);
          shellLayout = selectLeftTab(shellLayout, 'tree');
          currentSlideIndex = 0;
          selectedStageQuadId = null;
          layoutFollowsSlide = true;
          recompileCurrentDeck();
          schedulePersist();
          if (closeActiveModal) {
            closeModal();
          }
          renderAll();

          if (uploadSummary.failed > 0) {
            showToast(m.importAssetsWarning.replace('{n}', String(uploadSummary.failed)));
          } else if (uploadSummary.uploaded > 0) {
            showToast(m.importSuccessWithAssets.replace('{n}', String(uploadSummary.uploaded)));
          } else {
            showToast(m.importSuccess);
          }
        })
        .catch(() => {
          showToast(m.importError);
        });
    } else if (lower.endsWith('.mdx') || lower.endsWith('.mdl')) {
      void file
        .text()
        .then((text) => {
          if (lower.endsWith('.mdx')) {
            workspace = importExternalFolder(workspace, 'importados', { [file.name]: text }, {});
            shellLayout = selectLeftTab(shellLayout, 'tree');
            layoutFollowsSlide = true;
          } else {
            const targetProject =
              getProjectFolderNameForDeck(workspace.selectedDeck) ?? 'importados';
            const ensured = ensureProjectLayoutFolder(workspace, targetProject);
            workspace = createCustomLayout(ensured.snapshot, file.name, text, ensured.folderId);
            layoutFollowsSlide = false;
            shellLayout = selectRightTab(shellLayout, 'editor');
          }
          parsedLayouts = parseAllLayouts(workspace.layoutSources);
          currentSlideIndex = 0;
          selectedStageQuadId = null;
          recompileCurrentDeck();
          schedulePersist();
          if (closeActiveModal) {
            closeModal();
          }
          renderAll();
          showToast(m.importSuccess);
        })
        .catch(() => {
          showToast(m.importError);
        });
    }
  }

  menuNewDeckItem.addEventListener('click', () => {
    closeFileMenu();
    openNewDeckModal();
  });

  menuNewFolderItem.addEventListener('click', () => {
    closeFileMenu();
    openNewProjectModal();
  });

  menuMoveDeckItem.addEventListener('click', () => {
    closeFileMenu();
    const activeKey = workspace.selectedDeck;
    if (activeKey && activeKey in workspace.deckSources) {
      const slashIdx = activeKey.indexOf('/');
      const activeFile = slashIdx > 0 ? activeKey.slice(slashIdx + 1) : activeKey;
      openMoveDeckModal(activeKey, activeFile);
    }
  });

  menuOpenDeckItem.addEventListener('click', () => {
    closeFileMenu();
    openDeckFileInput.click();
  });

  menuNewLayoutItem.addEventListener('click', () => {
    closeFileMenu();
    openNewLayoutModal();
  });

  menuOpenLayoutItem.addEventListener('click', () => {
    closeFileMenu();
    openLayoutFileInput.click();
  });

  menuWorkspaceDirItem.addEventListener('click', () => {
    closeFileMenu();
    openWorkspaceLocationModal();
  });

  openDeckFileInput.addEventListener('change', () => {
    const file = openDeckFileInput.files?.[0];
    openDeckFileInput.value = '';
    if (file) {
      handleImportedFile(file, false);
    }
  });

  openLayoutFileInput.addEventListener('change', () => {
    const file = openLayoutFileInput.files?.[0];
    openLayoutFileInput.value = '';
    if (file) {
      handleImportedFile(file, false);
    }
  });

  function applyLayoutToActiveSlide(newLayoutName: string): void {
    const m = getMessages(workspace.locale);
    const targetLayout = parsedLayouts[newLayoutName];
    if (!targetLayout) {
      return;
    }
    const currentMdx = workspace.deckSources[workspace.selectedDeck] ?? '';
    const result = applySlideLayoutChange(currentMdx, currentSlideIndex, targetLayout);
    const fileKey = `deck:${workspace.selectedDeck}`;
    historyMap.set(fileKey, pushHistory(getFileHistory(fileKey, currentMdx), result.mdx));
    workspace = {
      ...workspace,
      deckSources: {
        ...workspace.deckSources,
        [workspace.selectedDeck]: result.mdx,
      },
      selectedLayout: newLayoutName,
    };
    layoutFollowsSlide = true;
    leftEditorDirty = false;
    rightEditorDirty = false;
    recompileCurrentDeck();
    schedulePersist();
    renderAll();
    const suffix =
      result.remappedBlocks > 0
        ? ` (${result.remappedBlocks} bloco(s) adaptados)`
        : '';
    showToast(`${m.layoutAppliedToast}: ${newLayoutName}${suffix}`);
  }

  slideLayoutSelect.addEventListener('change', () => {
    applyLayoutToActiveSlide(slideLayoutSelect.value);
  });

  adaptLayoutBtn.addEventListener('click', () => {
    const slide = compiledDeck.slides[currentSlideIndex];
    if (slide) {
      applyLayoutToActiveSlide(slide.layoutRef);
    }
  });

  fitSlideBtn.addEventListener('click', () => {
    const m = getMessages(workspace.locale);
    const slide = compiledDeck.slides[currentSlideIndex];
    if (!slide) {
      return;
    }
    const resolvedLayout = parsedLayouts[slide.layoutRef] ?? getFallbackLayout();
    const issues = evaluateSlideFit(slide, resolvedLayout, compiledDeck.meta.aspectRatio).filter(
      (i) => i.status === 'overflow',
    );
    if (!aiStatus.enabled) {
      shellLayout = selectLeftTab(shellLayout, 'editor');
      renderLayout();
      renderLeftEditorPane();
      renderStage();
      showToast(m.fitSlideOfflineToast);
      return;
    }
    const summary = issues
      .map((i) => `bloco :: ${i.quadId} (${Math.round(i.occupancyRatio * 100)}%, ${i.suggestion})`)
      .join('; ');
    aiInput.value = `Faça o fitting do slide #${currentSlideIndex + 1} (${slide.layoutRef}): ${summary}. Enxugue o texto levando detalhes para :: notes ou escolha um layout com mais espaço.`;
    aiDrawer.hidden = false;
    aiForm.requestSubmit();
  });

  paletteSelect.addEventListener('change', () => {
    const m = getMessages(workspace.locale);
    const selectedPalette = paletteSelect.value.trim() || null;
    const currentMdx = workspace.deckSources[workspace.selectedDeck] ?? '';
    const updatedMdx = setDeckPaletteInMdx(currentMdx, selectedPalette);
    const fileKey = `deck:${workspace.selectedDeck}`;
    historyMap.set(fileKey, pushHistory(getFileHistory(fileKey, currentMdx), updatedMdx));
    workspace = {
      ...workspace,
      deckSources: {
        ...workspace.deckSources,
        [workspace.selectedDeck]: updatedMdx,
      },
    };
    leftEditorDirty = false;
    recompileCurrentDeck();
    schedulePersist();
    renderAll();
    const selectedLabel =
      selectedPalette
        ? (DECK_PALETTES.find((p) => p.id === selectedPalette)?.label[workspace.locale] ??
          selectedPalette)
        : m.paletteFromLayout;
    showToast(`${m.paletteAppliedToast}: ${selectedLabel}`);
  });

  function createModalActionCard(
    title: string,
    desc: string,
    onClick: (btn: HTMLButtonElement) => void,
  ): HTMLButtonElement {
    const btn = createElement('button', 'sd-export-card');
    btn.type = 'button';
    btn.append(
      createElement('span', 'sd-export-card-title', title),
      createElement('span', 'sd-export-card-desc', desc),
    );
    btn.addEventListener('click', () => onClick(btn));
    return btn;
  }

  function triggerDirectExternalDeckExtract(extDeck: AIExternalDeckSummary): void {
    if (aiStreaming) {
      return;
    }
    aiDrawer.hidden = false;
    void convertAIExternalDeckDirect(extDeck.id).then((res) => {
      if (!res.ok) {
        aiHistory.push({
          role: 'assistant',
          content:
            workspace.locale === 'en'
              ? `Content extraction failed: ${res.message}`
              : `Falha ao extrair conteúdo: ${res.message}`,
        });
      } else {
        const layoutsText = Object.entries(res.layoutSummary)
          .map(([layout, count]) => `${layout} (${count})`)
          .join(', ');
        const assetsText =
          res.extractedAssets.length > 0
            ? workspace.locale === 'en'
              ? ` · ${res.extractedAssets.length} image(s) linked`
              : ` · ${res.extractedAssets.length} imagem(ns) vinculada(s)`
            : '';
        const warnText = res.warnings.length > 0 ? `\n\nAvisos: ${res.warnings.join(' ')}` : '';
        aiHistory.push({
          role: 'assistant',
          content:
            workspace.locale === 'en'
              ? `Content extracted from \`${extDeck.fileName}\` (${res.slideCount || extDeck.slideCount} slides, 0 AI tokens${assetsText}). Base layouts: ${layoutsText}.${warnText}`
              : `Conteúdo extraído de \`${extDeck.fileName}\` (${res.slideCount || extDeck.slideCount} slides, 0 tokens de IA${assetsText}). Layouts base: ${layoutsText}.${warnText}`,
          proposals: [res.proposal],
        });
      }
      persistAiSession();
      renderAIMessages();
    });
  }

  function triggerAiExternalDeckConvert(extDeck: AIExternalDeckSummary): void {
    if (aiStreaming || !aiStatus.enabled) {
      return;
    }
    aiDrawer.hidden = false;
    const prompt =
      workspace.locale === 'en'
        ? `Use analisar_apresentacao_externa for "${extDeck.fileName}" (id: ${extDeck.id}) and convert it 1:1 into a validated SimpleDeck .mdx presentation without rewriting or summarizing the original slides, reusing extracted assets/* images and preserving speaker notes in :: notes.`
        : `Use analisar_apresentacao_externa no arquivo "${extDeck.fileName}" (id: ${extDeck.id}) e converta-o 1:1 em uma apresentação SimpleDeck (.mdx) validada preservando fielmente todos os slides e textos originais (sem reescrever nem resumir), reaproveitando as imagens em assets/* e mantendo notas em :: notes.`;
    runAiTurn({ prompt });
  }

  function openExportModal(): void {
    const m = getMessages(workspace.locale);
    const grid = createElement('div', 'sd-export-grid');

    const baseName =
      workspace.selectedDeck
        .split('/')
        .pop()
        ?.replace(/\.mdx$/i, '') ?? 'apresentacao';

    const pptxCard = createModalActionCard(m.exportPptxTitle, m.exportPptxDesc, (btn) => {
      btn.disabled = true;
      showToast(m.exportingStatus);
      void exportDeckToPptx({
        deck: compiledDeck,
        layouts: parsedLayouts,
        fallbackLayout: getFallbackLayout(),
      })
        .then((bytes) => {
          triggerBrowserDownload(
            bytes,
            `${baseName}.pptx`,
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          );
          closeModal();
          showToast(m.exportSuccess);
        })
        .catch(() => {
          showToast(m.importError);
        })
        .finally(() => {
          btn.disabled = false;
        });
    });

    const pdfCard = createModalActionCard(m.exportPdfTitle, m.exportPdfDesc, (btn) => {
      btn.disabled = true;
      closeModal();
      void printDeckToPdf({
        deck: compiledDeck,
        layouts: parsedLayouts,
        fallbackLayout: getFallbackLayout(),
      }).finally(() => {
        btn.disabled = false;
      });
    });

    const zipCard = createModalActionCard(m.exportZipTitle, m.exportZipDesc, (btn) => {
      btn.disabled = true;
      showToast(m.exportingStatus);
      const deckSource = workspace.deckSources[workspace.selectedDeck] ?? '';
      const referencedAssets = collectReferencedAssets(deckSource, workspace.layoutSources);
      void fetchReferencedAssets(referencedAssets, async (assetName) => {
        const res = await fetch(`/api/assets/${encodeURIComponent(assetName)}`);
        if (!res.ok) {
          return null;
        }
        return new Uint8Array(await res.arrayBuffer());
      })
        .then((assets) =>
          exportSimpleDeckZip({
            name: baseName,
            deckSource,
            layoutSources: workspace.layoutSources,
            assets,
          }),
        )
        .then((bytes) => {
          triggerBrowserDownload(bytes, `${baseName}.simpledeck.zip`, 'application/zip');
          closeModal();
          showToast(m.exportSuccess);
        })
        .catch(() => {
          showToast(m.importError);
        })
        .finally(() => {
          btn.disabled = false;
        });
    });

    grid.append(pptxCard, pdfCard, zipCard);
    openCustomModal(m.exportModalTitle, [grid]);
  }

  function openImportModal(): void {
    const m = getMessages(workspace.locale);
    const grid = createElement('div', 'sd-export-grid');

    const fileInput = createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.zip,.simpledeck.zip,.mdx,.mdl';
    fileInput.hidden = true;

    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) {
        return;
      }
      handleImportedFile(file, true);
    });

    const importZipCard = createModalActionCard(m.importZipTitle, m.importZipDesc, () => {
      fileInput.click();
    });

    const externalDeckAvailable = aiStatus.mode === 'local' || aiStatus.enabled;
    const importPptxPdfCard = createModalActionCard(
      m.importExternalDeckTitle,
      externalDeckAvailable ? m.importExternalDeckDesc : m.importExternalDeckLocalOnly,
      () => {
        if (!externalDeckAvailable || aiStreaming) {
          return;
        }
        closeModal();
        aiExtDeckInput.click();
      },
    );
    importPptxPdfCard.disabled = !externalDeckAvailable || aiStreaming;

    grid.append(importZipCard, importPptxPdfCard, fileInput);

    if (externalDeckAvailable && aiExternalDecks.length > 0) {
      grid.append(createElement('div', 'sd-form-divider'));
      const heading = createElement(
        'div',
        'sd-import-pending-heading',
        m.importExternalDeckPendingHeading,
      );
      const list = createElement('div', 'sd-import-pending-list');
      for (const extDeck of aiExternalDecks) {
        const row = createElement('div', 'sd-import-pending-row');
        const info = createElement(
          'span',
          'sd-import-pending-name',
          `${extDeck.fileName} (${extDeck.slideCount} slides)`,
        );
        const actions = createElement('div', 'sd-import-pending-actions');

        const extractBtn = createElement(
          'button',
          'sd-menu-btn sd-menu-btn--primary',
          m.aiExternalDeckConvertBtn,
        );
        extractBtn.type = 'button';
        extractBtn.disabled = aiStreaming;
        extractBtn.addEventListener('click', () => {
          closeModal();
          triggerDirectExternalDeckExtract(extDeck);
        });

        const aiBtn = createElement(
          'button',
          'sd-menu-btn sd-menu-btn--subtle',
          m.aiExternalDeckConvertAiBtn,
        );
        aiBtn.type = 'button';
        aiBtn.hidden = !aiStatus.enabled;
        aiBtn.disabled = aiStreaming;
        aiBtn.addEventListener('click', () => {
          closeModal();
          triggerAiExternalDeckConvert(extDeck);
        });

        const rmBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', '×');
        rmBtn.type = 'button';
        rmBtn.setAttribute('aria-label', `Remover ${extDeck.fileName}`);
        rmBtn.addEventListener('click', () => {
          void removeAIExternalDeck(extDeck.id).then((res) => {
            if (res.ok) {
              aiExternalDecks = res.decks;
              renderReferenceDirsBar();
              openImportModal();
            }
          });
        });

        actions.append(extractBtn, aiBtn, rmBtn);
        row.append(info, actions);
        list.append(row);
      }
      grid.append(heading, list);
    }

    openCustomModal(m.importModalTitle, [grid]);
  }

  btnExport.addEventListener('click', openExportModal);
  btnImport.addEventListener('click', openImportModal);
  btnTrash.addEventListener('click', openTrashModal);

  btnPresent.addEventListener('click', launchFullscreenPresentation);
  fullscreenBtn.addEventListener('click', launchFullscreenPresentation);

  langBtn.addEventListener('click', () => {
    const nextLocale: Locale = workspace.locale === 'pt' ? 'en' : 'pt';
    workspace = { ...workspace, locale: nextLocale };
    schedulePersist();
    renderAll();
  });

  docLinkBtn.addEventListener('click', openDocsModal);
  railDocsBtn.addEventListener('click', openDocsModal);
  aiHelpBtn.addEventListener('click', openHelpModal);

  prevSlideBtn.addEventListener('click', () => {
    if (currentSlideIndex > 0) {
      currentSlideIndex -= 1;
      selectedStageQuadId = null;
      layoutFollowsSlide = true;
      syncSelectedLayoutWithActiveSlide();
      leftEditorSurface.clearHighlight();
      rightEditorSurface.clearHighlight();
      renderStage();
      renderLayoutsExplorer();
      renderRightEditorPane();
    }
  });

  nextSlideBtn.addEventListener('click', () => {
    if (currentSlideIndex < compiledDeck.slides.length - 1) {
      currentSlideIndex += 1;
      selectedStageQuadId = null;
      layoutFollowsSlide = true;
      syncSelectedLayoutWithActiveSlide();
      leftEditorSurface.clearHighlight();
      rightEditorSurface.clearHighlight();
      renderStage();
      renderLayoutsExplorer();
      renderRightEditorPane();
    }
  });

  // Editor ESQUERDO (.mdx) — debounce 150ms + Salvar / + Imagem / Undo / Redo
  leftEditorSurface.textarea.addEventListener('input', () => {
    const value = leftEditorSurface.textarea.value;
    leftEditorDirty = true;
    updateSaveButtonStates();
    if (leftEditorDebounceTimer !== undefined) {
      clearTimeout(leftEditorDebounceTimer);
    }
    leftEditorDebounceTimer = setTimeout(() => {
      commitLeftDeckContent(value, true);
    }, 150);
  });

  leftEditorSurface.saveBtn.addEventListener('click', saveLeftEditorNow);
  leftEditorSurface.insertImageBtn.addEventListener('click', () => {
    leftEditorSurface.imageUploadInput.click();
  });

  leftEditorSurface.imageUploadInput.addEventListener('change', () => {
    const file = leftEditorSurface.imageUploadInput.files?.[0];
    leftEditorSurface.imageUploadInput.value = '';
    if (!file) {
      return;
    }
    const m = getMessages(workspace.locale);
    void file
      .arrayBuffer()
      .then((buf) =>
        fetch(`/api/assets/upload?name=${encodeURIComponent(file.name)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: buf,
        }),
      )
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('upload_failed');
        }
        const data = (await res.json()) as { assetPath?: string };
        const assetPath = data.assetPath;
        if (!assetPath) {
          throw new Error('invalid_response');
        }
        const snippet = `\n![${file.name.replace(/\.[^.]+$/, '')}](${assetPath})\n`;
        const ta = leftEditorSurface.textarea;
        const start = ta.selectionStart ?? ta.value.length;
        const end = ta.selectionEnd ?? start;
        const nextVal = ta.value.slice(0, start) + snippet + ta.value.slice(end);
        ta.value = nextVal;
        commitLeftDeckContent(nextVal, true);
        showToast(`${m.insertImageToast} (${assetPath})`);
      })
      .catch(() => {
        showToast(m.insertImageErrorToast);
      });
  });

  leftEditorSurface.undoBtn.addEventListener('click', () => {
    const fileKey = `deck:${workspace.selectedDeck}`;
    const nextState = undoHistory(getFileHistory(fileKey, leftEditorSurface.textarea.value));
    historyMap.set(fileKey, nextState);
    leftEditorSurface.textarea.value = nextState.present;
    commitLeftDeckContent(nextState.present, false);
  });

  leftEditorSurface.redoBtn.addEventListener('click', () => {
    const fileKey = `deck:${workspace.selectedDeck}`;
    const nextState = redoHistory(getFileHistory(fileKey, leftEditorSurface.textarea.value));
    historyMap.set(fileKey, nextState);
    leftEditorSurface.textarea.value = nextState.present;
    commitLeftDeckContent(nextState.present, false);
  });

  // Editor DIREITO (.mdl) — debounce 150ms + Salvar / + Imagem / Undo / Redo
  rightEditorSurface.textarea.addEventListener('input', () => {
    if (isBuiltinLayout(workspace.selectedLayout)) {
      return;
    }
    const value = rightEditorSurface.textarea.value;
    rightEditorDirty = true;
    updateSaveButtonStates();
    if (rightEditorDebounceTimer !== undefined) {
      clearTimeout(rightEditorDebounceTimer);
    }
    rightEditorDebounceTimer = setTimeout(() => {
      commitRightLayoutContent(value, true);
    }, 150);
  });

  rightEditorSurface.saveBtn.addEventListener('click', saveRightEditorNow);
  rightEditorSurface.insertImageBtn.addEventListener('click', () => {
    if (!isBuiltinLayout(workspace.selectedLayout)) {
      rightEditorSurface.imageUploadInput.click();
    }
  });

  rightEditorSurface.imageUploadInput.addEventListener('change', () => {
    const file = rightEditorSurface.imageUploadInput.files?.[0];
    rightEditorSurface.imageUploadInput.value = '';
    if (!file || isBuiltinLayout(workspace.selectedLayout)) {
      return;
    }
    const m = getMessages(workspace.locale);
    void file
      .arrayBuffer()
      .then((buf) =>
        fetch(`/api/assets/upload?name=${encodeURIComponent(file.name)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: buf,
        }),
      )
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('upload_failed');
        }
        const data = (await res.json()) as { assetPath?: string };
        const assetPath = data.assetPath;
        if (!assetPath) {
          throw new Error('invalid_response');
        }
        const snippet = `\ndefault.bgimage="${assetPath}"\n`;
        const ta = rightEditorSurface.textarea;
        const start = ta.selectionStart ?? ta.value.length;
        const end = ta.selectionEnd ?? start;
        const nextVal = ta.value.slice(0, start) + snippet + ta.value.slice(end);
        ta.value = nextVal;
        commitRightLayoutContent(nextVal, true);
        showToast(`${m.insertImageToast} (${assetPath})`);
      })
      .catch(() => {
        showToast(m.insertImageErrorToast);
      });
  });

  rightEditorSurface.undoBtn.addEventListener('click', () => {
    if (isBuiltinLayout(workspace.selectedLayout)) {
      return;
    }
    const fileKey = `layout:${workspace.selectedLayout}`;
    const nextState = undoHistory(getFileHistory(fileKey, rightEditorSurface.textarea.value));
    historyMap.set(fileKey, nextState);
    rightEditorSurface.textarea.value = nextState.present;
    commitRightLayoutContent(nextState.present, false);
  });

  rightEditorSurface.redoBtn.addEventListener('click', () => {
    if (isBuiltinLayout(workspace.selectedLayout)) {
      return;
    }
    const fileKey = `layout:${workspace.selectedLayout}`;
    const nextState = redoHistory(getFileHistory(fileKey, rightEditorSurface.textarea.value));
    historyMap.set(fileKey, nextState);
    rightEditorSurface.textarea.value = nextState.present;
    commitRightLayoutContent(nextState.present, false);
  });

  document.addEventListener('keydown', (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      if (!activePresentation && (isLeftEditorVisible(shellLayout) || isRightEditorVisible(shellLayout))) {
        event.preventDefault();
        if (document.activeElement === rightEditorSurface.textarea) {
          saveRightEditorNow();
        } else if (document.activeElement === leftEditorSurface.textarea) {
          saveLeftEditorNow();
        } else {
          if (isLeftEditorVisible(shellLayout)) {
            saveLeftEditorNow();
          }
          if (isRightEditorVisible(shellLayout) && !isBuiltinLayout(workspace.selectedLayout)) {
            saveRightEditorNow();
          }
        }
      }
      return;
    }
    if (event.key === 'Escape') {
      if (!contextMenuEl.hidden) {
        closeContextMenu();
        return;
      }
      if (!modalBackdrop.hidden) {
        closeModal();
        return;
      }
    }
    if (event.key === 'F2' && !activePresentation && modalBackdrop.hidden) {
      const targetTag = (event.target as HTMLElement | null)?.tagName ?? '';
      if (targetTag !== 'INPUT' && targetTag !== 'TEXTAREA' && targetTag !== 'SELECT') {
        event.preventDefault();
        const focusedInRight = rightSidebar.contains(document.activeElement);
        if (
          focusedInRight &&
          workspace.selectedLayout &&
          !isBuiltinLayout(workspace.selectedLayout)
        ) {
          openRenameLayoutModal(workspace.selectedLayout);
        } else if (workspace.selectedDeck) {
          const fileName = workspace.selectedDeck.split('/').pop() ?? workspace.selectedDeck;
          openRenameDeckModal(workspace.selectedDeck, fileName);
        }
        return;
      }
    }
    if (event.key === 'F5' && !activePresentation) {
      event.preventDefault();
      launchFullscreenPresentation();
    }
  });

  /* ------------------------------------------------------------------------
     Assistente IA integrado na Barra Inferior (Harness v2 + Diff/Undo)
     ------------------------------------------------------------------------ */
  const aiHistory: StoredChatMessage[] = [];
  let aiStreaming = false;
  let aiAbortController: AbortController | null = null;
  let aiStatus: AIStatusResponse = {
    enabled: false,
    mode: 'offline',
    provider: null,
    model: null,
    code: 'CHECKING',
  };

  const PROPOSAL_DECISIONS_STORAGE_ID = 'ai-proposal-decisions-v1';

  function persistProposalDecisions(): void {
    void storeAdapter.setItem(PROPOSAL_DECISIONS_STORAGE_ID, JSON.stringify(aiProposalDecisions));
  }

  void storeAdapter.getItem(PROPOSAL_DECISIONS_STORAGE_ID).then((raw) => {
    if (!raw) {
      return;
    }
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed === 'object' && parsed !== null) {
        const clean: Record<string, ProposalDecision> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (v === 'applied' || v === 'dismissed' || v === 'pending') {
            clean[k] = v;
          }
        }
        aiProposalDecisions = clean;
        updateAiPendingIndicator();
        if (!aiDrawer.hidden) {
          renderAIMessages();
        }
      }
    } catch {
      // ignora cache corrompido de decisões
    }
  });

  function persistAiSession(): void {
    if (aiServerHistoryAvailable) {
      return;
    }
    void saveChatSession(
      {
        schemaVersion: 2,
        editorialMode: aiEditorialMode,
        messages: aiHistory,
      },
      storeAdapter,
    );
  }

  function resolveMessageProposals(
    msg: StoredChatMessage,
    msgIndex: number,
  ): { readonly explanation: string; readonly items: readonly IndexedProposal[] } {
    const parsed = extractAndValidateAIProposals(msg.content, {
      currentDeckMdx: workspace.deckSources[workspace.selectedDeck] ?? '',
      activeSlideIndex: currentSlideIndex,
      layouts: parsedLayouts,
    });
    const structuredProposals = msg.proposals ?? [];
    const effective = structuredProposals.length > 0 ? structuredProposals : parsed.proposals;
    const items: IndexedProposal[] = effective.map((proposal, proposalIndex) => ({
      key: buildProposalDecisionKey(aiActiveConversationId, msgIndex, proposalIndex, proposal),
      proposal,
    }));
    return { explanation: parsed.explanation, items };
  }

  function countConversationPendingProposals(): number {
    let pending = 0;
    for (let i = 0; i < aiHistory.length; i += 1) {
      const msg = aiHistory[i];
      if (!msg || msg.role !== 'assistant') {
        continue;
      }
      const { items } = resolveMessageProposals(msg, i);
      pending += countPendingProposals(items, aiProposalDecisions);
    }
    return pending;
  }

  function updateAiPendingIndicator(): void {
    const m = getMessages(workspace.locale);
    aiForm.classList.toggle('sd-ai-bar--working', aiStreaming);
    aiPendingBadge.classList.remove(
      'sd-ai-pending-badge--idle',
      'sd-ai-pending-badge--working',
    );
    if (aiStreaming) {
      aiPendingBadge.replaceChildren(
        createElement('span', 'sd-ai-spinner'),
        createElement('span', undefined, m.aiWorkingStatus),
      );
      aiPendingBadge.classList.add('sd-ai-pending-badge--working');
      aiPendingBadge.hidden = false;
      return;
    }
    const hasPendingCheckpoint = aiHistory.some(
      (msg) => msg.role === 'assistant' && msg.checkpoint?.decision === 'pending',
    );
    if (hasPendingCheckpoint) {
      aiPendingBadge.textContent = m.aiCheckpointTitle;
      aiPendingBadge.hidden = false;
      return;
    }
    const pending = countConversationPendingProposals();
    if (pending > 0) {
      aiPendingBadge.textContent = `${pending} ${m.aiPendingBadge}`;
      aiPendingBadge.hidden = false;
      return;
    }
    if (aiHistory.length > 0 && aiDrawer.hidden) {
      aiPendingBadge.textContent = m.aiOpenConversation;
      aiPendingBadge.classList.add('sd-ai-pending-badge--idle');
      aiPendingBadge.hidden = false;
      return;
    }
    aiPendingBadge.hidden = true;
  }

  function renderConversationPicker(): void {
    const m = getMessages(workspace.locale);
    aiConvSelect.hidden = !aiServerHistoryAvailable;
    aiNewConvBtn.hidden = !aiServerHistoryAvailable;
    aiClearBtn.textContent = aiServerHistoryAvailable ? m.aiArchiveConversation : m.aiClearChat;
    if (!aiServerHistoryAvailable) {
      return;
    }

    aiConvSelect.replaceChildren();
    if (aiConversations.length === 0 || aiActiveConversationId === null) {
      const placeholderOpt = createElement('option', undefined, m.aiConversationUntitled);
      placeholderOpt.value = '';
      placeholderOpt.selected = aiActiveConversationId === null;
      aiConvSelect.append(placeholderOpt);
    }

    for (const conv of aiConversations) {
      const label = conv.title ?? m.aiConversationUntitled;
      const opt = createElement('option', undefined, label);
      opt.value = conv.id;
      if (conv.id === aiActiveConversationId) {
        opt.selected = true;
      }
      aiConvSelect.append(opt);
    }
  }

  async function refreshServerConversations(autoLoadLatest = false): Promise<void> {
    const list = await fetchAIConversations();
    if (list === null) {
      return;
    }
    aiServerHistoryAvailable = true;
    aiConversations = [...list];
    if (autoLoadLatest && aiActiveConversationId === null) {
      const latest = aiConversations[0];
      if (latest) {
        await loadServerConversation(latest.id);
        return;
      }
      // SQLite é a fonte única da verdade quando o backend está ativo: limpa resíduo legado do IndexedDB
      aiHistory.length = 0;
      renderAIMessages();
    }
    renderConversationPicker();
    updateAiPendingIndicator();
  }

  async function loadServerConversation(conversationId: string): Promise<void> {
    const detail = await fetchAIConversationDetail(conversationId);
    if (!detail) {
      return;
    }
    aiActiveConversationId = detail.conversation.id;
    aiEditorialMode = detail.conversation.editorialMode;
    aiModeSelect.value = aiEditorialMode;
    aiHistory.splice(0, aiHistory.length, ...detail.messages);
    renderConversationPicker();
    renderAIMessages();
  }

  void loadChatSession(storeAdapter).then((session) => {
    if (!aiServerHistoryAvailable) {
      aiEditorialMode = session.editorialMode;
      aiHistory.splice(0, aiHistory.length, ...session.messages);
      aiModeSelect.value = aiEditorialMode;
      if (!aiDrawer.hidden) {
        renderAIMessages();
      }
    }
  });

  aiConvSelect.addEventListener('change', () => {
    const selectedId = aiConvSelect.value;
    if (!selectedId) {
      aiActiveConversationId = null;
      aiHistory.length = 0;
      renderAIMessages();
      return;
    }
    void loadServerConversation(selectedId);
  });

  aiNewConvBtn.addEventListener('click', () => {
    if (aiStreaming) {
      aiAbortController?.abort();
      aiAbortController = null;
    }
    void createAIConversation({ editorialMode: aiEditorialMode }).then((created) => {
      if (created) {
        aiActiveConversationId = created.id;
        aiConversations = [created, ...aiConversations.filter((c) => c.id !== created.id)];
      } else {
        aiActiveConversationId = null;
      }
      aiHistory.length = 0;
      renderConversationPicker();
      renderAIMessages();
    });
  });

  aiModeSelect.addEventListener('change', () => {
    const selected = aiModeSelect.value;
    if (
      selected === 'auto' ||
      selected === 'executivo' ||
      selected === 'didatico' ||
      selected === 'tecnico' ||
      selected === 'pitch'
    ) {
      aiEditorialMode = selected;
      persistAiSession();
      if (aiServerHistoryAvailable && aiActiveConversationId) {
        void updateAIConversation(aiActiveConversationId, { editorialMode: selected });
      }
    }
  });

  aiStopBtn.addEventListener('click', () => {
    aiAbortController?.abort();
    aiAbortController = null;
  });

  function updateAiStatusBadge(): void {
    if (aiStatus.enabled) {
      aiStatusPill.textContent = aiStatus.model ?? aiStatus.provider ?? 'IA Ativa';
    } else if (aiStatus.mode === 'vps') {
      aiStatusPill.textContent = 'VPS Demo (IA Off)';
    } else {
      aiStatusPill.textContent = 'Offline';
    }
  }

  void fetchAIStatus().then((status) => {
    aiStatus = status;
    updateAiStatusBadge();
    applyStaticStrings();
    if (status.historyEnabled) {
      void refreshServerConversations(true);
    }
    if (status.mode === 'local' || status.enabled) {
      void refreshExternalDecks();
    }
  });

  function applyProposalMutation(proposal: AIProposal): void {
    if (proposal.action === 'propose_layout') {
      const targetName = proposal.targetName ?? 'ia-layout.mdl';
      if (targetName in workspace.layoutSources) {
        const fileKey = `layout:${targetName}`;
        const prev = workspace.layoutSources[targetName] ?? '';
        historyMap.set(fileKey, pushHistory(getFileHistory(fileKey, prev), proposal.content));
        workspace = {
          ...workspace,
          layoutSources: { ...workspace.layoutSources, [targetName]: proposal.content },
        };
      } else {
        workspace = createCustomLayout(workspace, targetName, proposal.content);
      }
      parsedLayouts = parseAllLayouts(workspace.layoutSources);
      recompileCurrentDeck();
      return;
    }

    if (proposal.action === 'create_deck') {
      const targetFolder = workspace.deckFolders[0];
      if (!targetFolder) {
        return;
      }
      const compiled = compileDeck(proposal.content, {
        layouts: parsedLayouts,
        includeBuiltins: false,
      });
      const rawName = proposal.targetName ?? compiled.meta.title ?? 'apresentacao-ia';
      workspace = createDeckInFolder(
        workspace,
        targetFolder.id,
        rawName,
        compiled.meta.title,
        compiled.meta.defaultLayout,
      );
      workspace = {
        ...workspace,
        deckSources: {
          ...workspace.deckSources,
          [workspace.selectedDeck]: proposal.content,
        },
      };
      currentSlideIndex = 0;
      selectedStageQuadId = null;
      layoutFollowsSlide = true;
      leftEditorDirty = false;
      recompileCurrentDeck();
      return;
    }

    const currentMdx = workspace.deckSources[workspace.selectedDeck] ?? '';
    const nextMdx =
      proposal.action === 'replace_deck'
        ? proposal.content
        : applySlideUpdate(currentMdx, currentSlideIndex, proposal.content);

    const fileKey = `deck:${workspace.selectedDeck}`;
    historyMap.set(fileKey, pushHistory(getFileHistory(fileKey, currentMdx), nextMdx));
    workspace = {
      ...workspace,
      deckSources: {
        ...workspace.deckSources,
        [workspace.selectedDeck]: nextMdx,
      },
    };
    if (proposal.action === 'replace_deck') {
      currentSlideIndex = 0;
      selectedStageQuadId = null;
    }
    layoutFollowsSlide = true;
    leftEditorDirty = false;
    recompileCurrentDeck();
  }

  function saveProposalAsNewDeck(proposal: AIProposal, decisionKey?: string): void {
    const m = getMessages(workspace.locale);
    applyProposalMutation({ ...proposal, action: 'create_deck' });
    if (decisionKey) {
      aiProposalDecisions[decisionKey] = 'applied';
      persistProposalDecisions();
    }
    if (countConversationPendingProposals() === 0) {
      aiDrawer.hidden = true;
    }
    void saveWorkspace(workspace, storeAdapter);
    renderAll();
    renderAIMessages();
    showToast(`${m.aiAppliedToast} (${workspace.selectedDeck})`);
  }

  function applyAIProposal(proposal: AIProposal, decisionKey?: string): void {
    const m = getMessages(workspace.locale);
    applyProposalMutation(proposal);
    if (decisionKey) {
      aiProposalDecisions[decisionKey] = 'applied';
      persistProposalDecisions();
    }
    // Só fecha a gaveta automaticamente quando não restarem outras propostas pendentes
    if (countConversationPendingProposals() === 0) {
      aiDrawer.hidden = true;
    }
    void saveWorkspace(workspace, storeAdapter);
    renderAll();
    renderAIMessages();
    showToast(m.aiAppliedToast);
  }

  function applyProposalBatch(items: readonly IndexedProposal[]): void {
    const m = getMessages(workspace.locale);
    const pendingValid = items.filter(
      (item) =>
        !item.proposal.hasErrors && getProposalDecision(aiProposalDecisions, item.key) === 'pending',
    );
    if (pendingValid.length === 0) {
      return;
    }
    const ordered = sortProposalsForBatchApply(pendingValid);
    for (const item of ordered) {
      applyProposalMutation(item.proposal);
      aiProposalDecisions[item.key] = 'applied';
    }
    persistProposalDecisions();
    if (countConversationPendingProposals() === 0) {
      aiDrawer.hidden = true;
    }
    void saveWorkspace(workspace, storeAdapter);
    renderAll();
    renderAIMessages();
    showToast(`${ordered.length}× ${m.aiBatchAppliedToast}`);
  }

  function dismissProposal(decisionKey: string): void {
    aiProposalDecisions[decisionKey] = 'dismissed';
    persistProposalDecisions();
    renderAIMessages();
  }

  function dismissProposalBatch(items: readonly IndexedProposal[]): void {
    for (const item of items) {
      if (getProposalDecision(aiProposalDecisions, item.key) === 'pending') {
        aiProposalDecisions[item.key] = 'dismissed';
      }
    }
    persistProposalDecisions();
    renderAIMessages();
  }

  function renderAIMessages(): void {
    const m = getMessages(workspace.locale);
    aiMessagesEl.replaceChildren();

    if (!aiStatus.enabled && aiHistory.length === 0) {
      aiMessagesEl.append(createElement('div', 'sd-ai-msg sd-ai-msg--assistant', m.aiDisabledHint));
      updateAiPendingIndicator();
      return;
    }

    for (let msgIndex = 0; msgIndex < aiHistory.length; msgIndex += 1) {
      const msg = aiHistory[msgIndex];
      if (!msg) {
        continue;
      }
      if (msg.role === 'user') {
        aiMessagesEl.append(createElement('div', 'sd-ai-msg sd-ai-msg--user', msg.content));
        continue;
      }

      const container = createElement('div', 'sd-ai-msg sd-ai-msg--assistant');

      if (msg.tools && msg.tools.length > 0) {
        const toolsRow = createElement('div', 'sd-ai-tools-list');
        for (const step of msg.tools) {
          const icon = step.status === 'ok' ? '✓' : step.status === 'repair' ? '↻' : '⋯';
          const pill = createElement(
            'span',
            `sd-ai-tool-pill sd-ai-tool-pill--${step.status}`,
            `${icon} ${step.name}: ${step.summary}`,
          );
          toolsRow.append(pill);
        }
        container.append(toolsRow);
      }

      const { explanation, items } = resolveMessageProposals(msg, msgIndex);

      if (explanation.length > 0) {
        container.append(createElement('div', undefined, explanation));
      } else if (items.length === 0 && msg.content.length > 0) {
        container.append(createElement('div', undefined, msg.content));
      }

      const isActiveAssistantStream = aiStreaming && msgIndex === aiHistory.length - 1;
      if (isActiveAssistantStream) {
        const runningStep = [...(msg.tools ?? [])]
          .reverse()
          .find((step) => step.status === 'running');
        const statusLabel = runningStep ? runningStep.summary : m.aiThinkingLabel;
        const thinkingEl = createElement('div', 'sd-ai-thinking');
        const dots = createElement('span', 'sd-ai-dots');
        dots.append(
          createElement('span'),
          createElement('span'),
          createElement('span'),
        );
        thinkingEl.append(dots, createElement('span', undefined, statusLabel));
        container.append(thinkingEl);
      }

      const pendingInMessage = countPendingProposals(items, aiProposalDecisions);
      if (pendingInMessage >= 2) {
        const batchBar = createElement('div', 'sd-ai-proposal-batch-bar');
        batchBar.append(
          createElement(
            'span',
            'sd-ai-proposal-batch-label',
            `${pendingInMessage} ${m.aiPendingBadge}`,
          ),
        );
        const batchActions = createElement('div', 'sd-ai-proposal-actions');

        const applyAllBtn = createElement(
          'button',
          'sd-menu-btn sd-menu-btn--primary',
          `${m.aiApplyAll} (${pendingInMessage})`,
        );
        applyAllBtn.type = 'button';
        applyAllBtn.addEventListener('click', () => applyProposalBatch(items));

        const dismissAllBtn = createElement(
          'button',
          'sd-menu-btn sd-menu-btn--subtle',
          m.aiDismissAll,
        );
        dismissAllBtn.type = 'button';
        dismissAllBtn.addEventListener('click', () => dismissProposalBatch(items));

        batchActions.append(applyAllBtn, dismissAllBtn);
        batchBar.append(batchActions);
        container.append(batchBar);
      }

      for (const { key: decisionKey, proposal } of items) {
        const decision = getProposalDecision(aiProposalDecisions, decisionKey);
        const cardClass =
          decision === 'applied'
            ? 'sd-ai-proposal-card sd-ai-proposal-card--applied'
            : decision === 'dismissed'
              ? 'sd-ai-proposal-card sd-ai-proposal-card--dismissed'
              : 'sd-ai-proposal-card';
        const card = createElement('div', cardClass);
        const head = createElement('div', 'sd-ai-proposal-head');

        const currentBase =
          proposal.action === 'propose_layout'
            ? (workspace.layoutSources[proposal.targetName ?? ''] ?? '')
            : (workspace.deckSources[workspace.selectedDeck] ?? '');
        const diff = computeLineDiffSummary(currentBase, proposal.content);

        const label = proposal.targetName
          ? `${proposal.action} · ${proposal.targetName} (+${diff.added} / -${diff.removed})`
          : `${proposal.action} (+${diff.added} / -${diff.removed})`;
        head.append(createElement('span', 'sd-ai-proposal-meta', label));

        if (decision === 'applied') {
          head.append(
            createElement('span', 'sd-ai-proposal-state sd-ai-proposal-state--applied', m.aiAppliedState),
          );
        } else if (decision === 'dismissed') {
          head.append(
            createElement('span', 'sd-ai-proposal-state sd-ai-proposal-state--dismissed', m.aiDismissedState),
          );
        } else {
          const statusBadge = createElement(
            'span',
            proposal.hasErrors
              ? 'sd-diag-badge sd-diag-badge--error'
              : proposal.diagnostics.length > 0
                ? 'sd-diag-badge sd-diag-badge--warn'
                : 'sd-diag-badge',
            proposal.diagnostics.length === 0
              ? m.aiProposalValid
              : `${proposal.diagnostics.length} ${m.diagnosticsCount}`,
          );
          head.append(statusBadge);
        }

        const actions = createElement('div', 'sd-ai-proposal-actions');

        const applyLabel =
          proposal.action === 'create_deck'
            ? m.aiSaveAsNewDeck
            : proposal.action === 'propose_layout'
              ? m.aiApplyLayout
              : m.aiApplyProposal;

        const applyBtn = createElement(
          'button',
          decision === 'pending'
            ? 'sd-menu-btn sd-menu-btn--primary'
            : 'sd-menu-btn sd-menu-btn--subtle',
          applyLabel,
        );
        applyBtn.type = 'button';
        applyBtn.disabled = proposal.hasErrors;
        applyBtn.addEventListener('click', () => applyAIProposal(proposal, decisionKey));

        actions.append(applyBtn);

        if (proposal.action === 'replace_deck') {
          const saveNewBtn = createElement(
            'button',
            'sd-menu-btn sd-menu-btn--subtle',
            m.aiSaveAsNewDeck,
          );
          saveNewBtn.type = 'button';
          saveNewBtn.disabled = proposal.hasErrors;
          saveNewBtn.addEventListener('click', () => saveProposalAsNewDeck(proposal, decisionKey));
          actions.append(saveNewBtn);
        }

        if (decision === 'pending') {
          const dismissBtn = createElement(
            'button',
            'sd-menu-btn sd-menu-btn--subtle',
            m.aiDismiss,
          );
          dismissBtn.type = 'button';
          dismissBtn.addEventListener('click', () => dismissProposal(decisionKey));
          actions.append(dismissBtn);
        } else if (decision === 'applied') {
          const undoQuickBtn = createElement('button', 'sd-menu-btn sd-menu-btn--subtle', m.undo);
          undoQuickBtn.type = 'button';
          undoQuickBtn.addEventListener('click', () => {
            if (proposal.action === 'propose_layout') {
              rightEditorSurface.undoBtn.click();
            } else {
              leftEditorSurface.undoBtn.click();
            }
          });
          actions.append(undoQuickBtn);
        }

        card.append(head, actions);

        if (proposal.diagnostics.length > 0) {
          const diagList = createElement('div', 'sd-editor-diagnostics');
          for (const d of proposal.diagnostics) {
            const row = createElement(
              'div',
              d.severity === 'error'
                ? 'sd-diag-item sd-diag-item--error'
                : 'sd-diag-item sd-diag-item--warning',
            );
            row.append(
              createElement('strong', undefined, `[${d.code}]`),
              createElement('span', undefined, d.message),
            );
            diagList.append(row);
          }
          card.append(diagList);
        }

        const lineCount = proposal.content.split('\n').length;
        const details = createElement('details', 'sd-ai-proposal-code');
        details.append(
          createElement('summary', undefined, `${m.aiViewCode} (${lineCount} linhas)`),
          createElement('pre', 'sd-ai-proposal-preview', proposal.content),
        );
        card.append(details);
        container.append(card);
      }

      if (msg.checkpoint) {
        const cp = msg.checkpoint;
        const isHighCost =
          cp.spentUsd >= 0.25 ||
          (cp.estimatedRemainingUsd !== null && cp.estimatedRemainingUsd >= 0.5) ||
          (cp.spentUsd >= 0.1 && cp.estimatedRemainingPercent >= 75);
        const isResolved = cp.decision !== 'pending';
        const formatUsdWithCents = (usd: number): string => {
          if (usd < 0.0001) {
            return '<US$ 0.0001';
          }
          if (usd < 0.1) {
            const cents = (usd * 100).toFixed(1);
            return `US$ ${usd.toFixed(4)} (~${cents}¢)`;
          }
          return `US$ ${usd.toFixed(2)}`;
        };

        const cpCard = createElement(
          'div',
          `sd-ai-checkpoint-card${isHighCost && !isResolved ? ' sd-ai-checkpoint-card--warn' : ''}${isResolved ? ' sd-ai-checkpoint-card--resolved' : ''}`,
        );
        const cpHead = createElement('div', 'sd-ai-checkpoint-head');
        cpHead.append(
          createElement(
            'span',
            'sd-ai-checkpoint-title',
            `${m.aiCheckpointTitle} · ${cp.cyclesCompleted} ciclos`,
          ),
        );
        if (cp.decision === 'continued') {
          cpHead.append(createElement('span', 'sd-ai-proposal-state', m.aiCheckpointContinued));
        } else if (cp.decision === 'stopped') {
          cpHead.append(createElement('span', 'sd-ai-proposal-state', m.aiCheckpointStopped));
        }

        const metricsRow = createElement('div', 'sd-ai-checkpoint-metrics');
        metricsRow.append(
          createElement('span', 'sd-ai-checkpoint-chip', `Gasto: ${formatUsdWithCents(cp.spentUsd)}`),
          createElement(
            'span',
            'sd-ai-checkpoint-chip',
            `Falta estimado: ~${cp.estimatedRemainingPercent}%`,
          ),
        );
        if (cp.estimatedRemainingUsd !== null) {
          metricsRow.append(
            createElement(
              'span',
              'sd-ai-checkpoint-chip',
              `Projeção restante: ~${formatUsdWithCents(cp.estimatedRemainingUsd)}`,
            ),
          );
        }

        const cpSummary = createElement('div', 'sd-ai-checkpoint-summary', cp.summary);
        cpCard.append(cpHead, metricsRow, cpSummary);

        if (isHighCost && !isResolved) {
          cpCard.append(createElement('div', 'sd-ai-checkpoint-warn-note', m.aiCheckpointHighCostWarn));
        }

        if (cp.decision === 'pending') {
          const cpActions = createElement('div', 'sd-ai-checkpoint-actions');
          const authBtn = createElement(
            'button',
            'sd-menu-btn sd-menu-btn--primary',
            m.aiCheckpointAuthorize.replace('{n}', String(cp.nextCycles)),
          );
          authBtn.type = 'button';
          authBtn.disabled = aiStreaming;
          authBtn.addEventListener('click', () => {
            if (aiStreaming) {
              return;
            }
            cp.decision = 'continued';
            persistAiSession();
            runAiTurn({ resumeCheckpoint: cp });
          });

          const stopHereBtn = createElement(
            'button',
            'sd-menu-btn sd-menu-btn--subtle',
            m.aiCheckpointStop,
          );
          stopHereBtn.type = 'button';
          stopHereBtn.addEventListener('click', () => {
            cp.decision = 'stopped';
            persistAiSession();
            renderAIMessages();
          });

          cpActions.append(authBtn, stopHereBtn);
          cpCard.append(cpActions);
        }

        container.append(cpCard);
      }

      if (msg.usage) {
        const costText =
          msg.usage.estimatedCostUsd < 0.0001
            ? '<$0.0001'
            : `$${msg.usage.estimatedCostUsd.toFixed(4)}`;
        const usageLine = createElement(
          'div',
          'sd-ai-usage-line',
          `${msg.usage.rounds} rodada(s) · ${msg.usage.totalTokens.toLocaleString()} tokens · ${costText}`,
        );
        container.append(usageLine);
      }

      aiMessagesEl.append(container);
    }

    aiMessagesEl.scrollTop = aiMessagesEl.scrollHeight;
    updateAiPendingIndicator();
  }

  aiLeadingBtn.addEventListener('click', () => {
    aiDrawer.hidden = !aiDrawer.hidden;
    if (!aiDrawer.hidden) {
      renderAIMessages();
    } else {
      updateAiPendingIndicator();
    }
  });

  aiCloseDrawerBtn.addEventListener('click', () => {
    aiDrawer.hidden = true;
    updateAiPendingIndicator();
  });

  aiClearBtn.addEventListener('click', () => {
    aiAbortController?.abort();
    aiAbortController = null;
    if (aiServerHistoryAvailable && aiActiveConversationId) {
      const archivingId = aiActiveConversationId;
      aiActiveConversationId = null;
      aiHistory.length = 0;
      void updateAIConversation(archivingId, { archived: true }).then(() => {
        void refreshServerConversations(false);
      });
      renderConversationPicker();
      renderAIMessages();
      return;
    }
    aiHistory.length = 0;
    persistAiSession();
    renderAIMessages();
  });

  function runAiTurn(options: {
    readonly prompt?: string;
    readonly resumeCheckpoint?: AIChatCheckpoint;
  }): void {
    if (aiStreaming) {
      return;
    }

    const promptText = options.prompt?.trim() ?? '';
    const resumeCp = options.resumeCheckpoint;
    if (!promptText && !resumeCp) {
      return;
    }

    aiDrawer.hidden = false;
    if (promptText) {
      aiInput.value = '';
      aiHistory.push({ role: 'user', content: promptText });
    }
    const assistantEntry: StoredChatMessage = {
      role: 'assistant',
      content: '',
      tools: [],
      proposals: [],
    };
    aiHistory.push(assistantEntry);
    aiStreaming = true;
    aiSendBtn.disabled = true;
    aiStopBtn.hidden = false;
    aiAbortController = new AbortController();
    renderAIMessages();

    const layoutSpecs = Object.values(parsedLayouts).map((layout) => ({
      name: layout.name,
      blocks: Object.keys(layout.quadrilaterals),
    }));

    const baseMessages = compactMessagesForApi(aiHistory.slice(0, -1));
    const apiMessages =
      resumeCp && baseMessages.length === 0
        ? [
            {
              role: 'user' as const,
              content: 'Continue exatamente de onde parou usando os assets já disponíveis.',
            },
          ]
        : resumeCp
          ? [
              ...baseMessages,
              {
                role: 'user' as const,
                content: 'Continue exatamente de onde parou usando os assets já disponíveis.',
              },
            ]
          : baseMessages;

    void streamAIChat(
      {
        ...(aiActiveConversationId ? { conversationId: aiActiveConversationId } : {}),
        ...(resumeCp ? { resumeCheckpointId: resumeCp.checkpointId } : {}),
        messages: apiMessages,
        editorialMode: aiEditorialMode,
        currentDeckName: workspace.selectedDeck,
        currentDeckMdx: workspace.deckSources[workspace.selectedDeck] ?? '',
        activeSlideIndex: currentSlideIndex,
        availableLayouts: Object.keys(workspace.layoutSources),
        layoutSpecs,
        layoutSources: workspace.layoutSources,
        workspaceDecks: workspace.deckSources,
      },
      {
        onConversation: (conv) => {
          aiServerHistoryAvailable = true;
          aiActiveConversationId = conv.id;
          const nowIso = new Date().toISOString();
          const existing = aiConversations.find((c) => c.id === conv.id);
          const summary: AIConversationSummary = {
            id: conv.id,
            title: conv.title,
            editorialMode: conv.editorialMode,
            archived: false,
            createdAt: existing?.createdAt ?? nowIso,
            updatedAt: nowIso,
          };
          aiConversations = [summary, ...aiConversations.filter((c) => c.id !== conv.id)];
          renderConversationPicker();
        },
        onTool: (step) => {
          const list = assistantEntry.tools ?? [];
          const existingIdx = list.findIndex(
            (t) => t.name === step.name && t.status === 'running',
          );
          if (step.status !== 'running' && existingIdx >= 0) {
            list[existingIdx] = step;
          } else {
            list.push(step);
          }
          assistantEntry.tools = list;
          renderAIMessages();
        },
        onReset: () => {
          assistantEntry.content = '';
          renderAIMessages();
        },
        onToken: (delta) => {
          assistantEntry.content += delta;
          renderAIMessages();
        },
        onProposal: (proposal) => {
          const list = assistantEntry.proposals ?? [];
          list.push(proposal);
          assistantEntry.proposals = list;
          renderAIMessages();
        },
        onCheckpoint: (checkpoint) => {
          assistantEntry.checkpoint = checkpoint;
          renderAIMessages();
        },
        onUsage: (usage) => {
          assistantEntry.usage = usage;
          renderAIMessages();
        },
        onDone: () => {
          aiStreaming = false;
          aiSendBtn.disabled = false;
          aiStopBtn.hidden = true;
          aiAbortController = null;
          if (
            assistantEntry.content.trim().length === 0 &&
            (assistantEntry.proposals?.length ?? 0) === 0 &&
            !assistantEntry.checkpoint
          ) {
            assistantEntry.content =
              'A geração terminou sem texto ou proposta retornada pelo modelo. Tente novamente ou peça em etapas menores.';
          }
          persistAiSession();
          if (aiServerHistoryAvailable) {
            void refreshServerConversations(false);
          }
          renderAIMessages();
        },
        onError: (message) => {
          aiStreaming = false;
          aiSendBtn.disabled = false;
          aiStopBtn.hidden = true;
          aiAbortController = null;
          assistantEntry.content =
            assistantEntry.content.length > 0 ? assistantEntry.content : message;
          persistAiSession();
          if (aiServerHistoryAvailable) {
            void refreshServerConversations(false);
          }
          renderAIMessages();
        },
      },
      aiAbortController.signal,
    );
  }

  let aiRefDirs: readonly AIReferenceDirSummary[] = [];
  let aiExternalDecks: readonly AIExternalDeckSummary[] = [];

  function renderReferenceDirsBar(): void {
    const m = getMessages(workspace.locale);
    aiRefDirsBar.replaceChildren();
    if (aiRefDirs.length === 0 && aiExternalDecks.length === 0) {
      aiRefDirsBar.hidden = true;
      return;
    }
    aiRefDirsBar.hidden = false;

    if (aiRefDirs.length > 0) {
      aiRefDirsBar.append(
        createElement(
          'span',
          'sd-ai-refdirs-label',
          workspace.locale === 'en' ? 'References (read-only):' : 'Referências (somente leitura):',
        ),
      );
      for (const dir of aiRefDirs) {
        const chip = createElement('span', 'sd-ai-refdir-chip');
        chip.append(createIcon('folder', 11), createElement('span', undefined, dir.alias));
        const rmBtn = createElement('button', 'sd-ai-refdir-remove', '×');
        rmBtn.type = 'button';
        rmBtn.title = `Desconectar ${dir.alias}`;
        rmBtn.setAttribute('aria-label', `Desconectar pasta ${dir.alias}`);
        rmBtn.addEventListener('click', () => {
          void removeAIReferenceDir(dir.id).then((res) => {
            if (res.ok) {
              aiRefDirs = res.dirs;
              renderReferenceDirsBar();
            }
          });
        });
        chip.append(rmBtn);
        aiRefDirsBar.append(chip);
      }
    }

    if (aiExternalDecks.length > 0) {
      aiRefDirsBar.append(
        createElement(
          'span',
          'sd-ai-refdirs-label',
          workspace.locale === 'en' ? 'PPTX/PDF:' : 'PPTX/PDF:',
        ),
      );
      for (const extDeck of aiExternalDecks) {
        const chip = createElement('span', 'sd-ai-extdeck-chip');
        chip.append(
          createIcon('file-deck', 11),
          createElement('span', undefined, `${extDeck.fileName} · ${extDeck.slideCount}s`),
        );
        const convertBtn = createElement(
          'button',
          'sd-ai-extdeck-convert',
          m.aiExternalDeckConvertBtn,
        );
        convertBtn.type = 'button';
        convertBtn.disabled = aiStreaming;
        convertBtn.title =
          workspace.locale === 'en'
            ? 'Instant content extraction (text, tables, images, and notes, $0, no AI)'
            : 'Extratora rápida de conteúdo (textos, tabelas, imagens e notas, $0, sem IA)';
        convertBtn.addEventListener('click', () => {
          triggerDirectExternalDeckExtract(extDeck);
        });

        const convertAiBtn = createElement(
          'button',
          'sd-ai-extdeck-ai-btn',
          m.aiExternalDeckConvertAiBtn,
        );
        convertAiBtn.type = 'button';
        convertAiBtn.hidden = !aiStatus.enabled;
        convertAiBtn.disabled = aiStreaming;
        convertAiBtn.title =
          workspace.locale === 'en'
            ? 'Optional: convert/adapt with AI assistant'
            : 'Opcional: converter ou adaptar usando o assistente de IA';
        convertAiBtn.addEventListener('click', () => {
          triggerAiExternalDeckConvert(extDeck);
        });

        const rmBtn = createElement('button', 'sd-ai-refdir-remove', '×');
        rmBtn.type = 'button';
        rmBtn.title = `Remover ${extDeck.fileName}`;
        rmBtn.setAttribute('aria-label', `Remover arquivo externo ${extDeck.fileName}`);
        rmBtn.addEventListener('click', () => {
          void removeAIExternalDeck(extDeck.id).then((res) => {
            if (res.ok) {
              aiExternalDecks = res.decks;
              renderReferenceDirsBar();
            }
          });
        });
        chip.append(convertBtn, convertAiBtn, rmBtn);
        aiRefDirsBar.append(chip);
      }
    }
  }

  async function refreshReferenceDirs(): Promise<void> {
    const dirs = await fetchAIReferenceDirs();
    if (dirs) {
      aiRefDirs = dirs;
      renderReferenceDirsBar();
    }
  }

  async function refreshExternalDecks(): Promise<void> {
    const decks = await fetchAIExternalDecks();
    if (decks) {
      aiExternalDecks = decks;
      renderReferenceDirsBar();
    }
  }

  aiExtDeckInput.addEventListener('change', () => {
    const file = aiExtDeckInput.files?.[0];
    aiExtDeckInput.value = '';
    if (!file) {
      return;
    }
    const m = getMessages(workspace.locale);
    aiDrawer.hidden = false;
    showToast(m.aiExternalDeckUploading);
    void file
      .arrayBuffer()
      .then((buf) => uploadAIExternalDeck(file.name, buf))
      .then((res) => {
        if (!res.ok) {
          aiHistory.push({
            role: 'assistant',
            content:
              workspace.locale === 'en'
                ? `Could not analyze "${file.name}": ${res.message}`
                : `Não foi possível analisar "${file.name}": ${res.message}`,
          });
          persistAiSession();
          renderAIMessages();
          return;
        }
        aiExternalDecks = res.decks;
        renderReferenceDirsBar();
        const assetsInfo =
          res.deck.extractedAssets.length > 0
            ? workspace.locale === 'en'
              ? ` · ${res.deck.extractedAssets.length} image(s) extracted to assets/*`
              : ` · ${res.deck.extractedAssets.length} imagem(ns) extraída(s) em assets/*`
            : '';
        const warnInfo =
          res.deck.warnings.length > 0 ? `\n\nAvisos: ${res.deck.warnings.join(' ')}` : '';
        aiHistory.push({
          role: 'assistant',
          content:
            workspace.locale === 'en'
              ? `Analyzed \`${res.deck.fileName}\` (${res.deck.slideCount} slides, ${res.deck.aspectRatio}${assetsInfo}). Click **Convert** on the chip above or tell me how you want to recreate it in SimpleDeck.${warnInfo}`
              : `Arquivo \`${res.deck.fileName}\` analisado (${res.deck.slideCount} slides, ${res.deck.aspectRatio}${assetsInfo}). Clique em **Converter** no chip acima ou diga como prefere recriá-lo no SimpleDeck.${warnInfo}`,
        });
        persistAiSession();
        renderAIMessages();
        showToast(m.aiExternalDeckReadyToast.replace('{n}', String(res.deck.slideCount)));
      });
  });

  void refreshReferenceDirs();

  async function handleAiSlashCommand(rawPrompt: string): Promise<boolean> {
    const parsed = parseSlashCommand(rawPrompt);
    if (!parsed) {
      return false;
    }

    const trimmed = rawPrompt.trim();
    aiDrawer.hidden = false;
    aiInput.value = '';
    aiHistory.push({ role: 'user', content: trimmed });

    if (parsed.kind === 'help') {
      aiHistory.push({
        role: 'assistant',
        content: formatSlashHelpMessage(workspace.locale),
      });
      persistAiSession();
      renderAIMessages();
      return true;
    }

    if (parsed.kind === 'unknown') {
      aiHistory.push({
        role: 'assistant',
        content: formatUnknownSlashCommandMessage(
          parsed.command,
          parsed.suggestion,
          workspace.locale,
        ),
      });
      persistAiSession();
      renderAIMessages();
      return true;
    }

    if (parsed.kind === 'add-dir') {
      if (!parsed.path) {
        aiHistory.push({
          role: 'assistant',
          content:
            workspace.locale === 'en'
              ? 'Usage: `/add-dir <folder-path>` (e.g. `/add-dir ~/projects/my-repo`). The AI can read docs and source files in read-only mode, blocking `.env` and credentials.'
              : 'Uso: `/add-dir <caminho-da-pasta>` (ex.: `/add-dir ~/projetos/meu-repo`). A IA poderá ler documentação e código em modo somente-leitura, bloqueando `.env` e credenciais.',
        });
        persistAiSession();
        renderAIMessages();
        return true;
      }
      const res = await addAIReferenceDir(parsed.path);
      if (res.ok) {
        aiRefDirs = res.dirs;
        renderReferenceDirsBar();
        aiHistory.push({
          role: 'assistant',
          content:
            workspace.locale === 'en'
              ? `Connected read-only reference folder: \`${res.dir.alias}\`. The AI can now consult its files via \`listar_referencias\` and \`ler_referencia\` (blocking \`.env\`, keys, and binaries).`
              : `Pasta de referência conectada (somente leitura): \`${res.dir.alias}\`. Agora a IA pode consultar arquivos dela usando \`listar_referencias\` e \`ler_referencia\` (com bloqueio automático de \`.env\`, chaves e binários).`,
        });
      } else {
        aiHistory.push({
          role: 'assistant',
          content:
            workspace.locale === 'en'
              ? `Could not connect folder: ${res.message}`
              : `Não foi possível conectar a pasta: ${res.message}`,
        });
      }
      persistAiSession();
      renderAIMessages();
      return true;
    }

    if (parsed.kind === 'dirs') {
      await refreshReferenceDirs();
      aiHistory.push({
        role: 'assistant',
        content:
          aiRefDirs.length > 0
            ? workspace.locale === 'en'
              ? `Connected read-only reference folders: ${aiRefDirs.map((d) => `\`${d.alias}\``).join(', ')}. Use \`/rm-dir <name>\` or click × to disconnect.`
              : `Pastas de referência conectadas (somente leitura): ${aiRefDirs.map((d) => `\`${d.alias}\``).join(', ')}. Use \`/rm-dir <nome>\` ou clique em × para desconectar.`
            : workspace.locale === 'en'
              ? 'No external reference folder connected yet. Use `/add-dir ~/path/to/folder` to connect a read-only folder.'
              : 'Nenhuma pasta externa conectada ainda. Use `/add-dir ~/caminho/da/pasta` para conectar uma pasta somente-leitura.',
      });
      persistAiSession();
      renderAIMessages();
      return true;
    }

    if (!parsed.target) {
      aiHistory.push({
        role: 'assistant',
        content:
          workspace.locale === 'en'
            ? 'Usage: `/rm-dir <folder-name>` (or click × next to the folder at the top of the drawer).'
            : 'Uso: `/rm-dir <nome-da-pasta>` (ou clique no × ao lado da pasta no topo da gaveta).',
      });
      persistAiSession();
      renderAIMessages();
      return true;
    }
    const res = await removeAIReferenceDir(parsed.target);
    if (res.ok) {
      aiRefDirs = res.dirs;
      renderReferenceDirsBar();
      aiHistory.push({
        role: 'assistant',
        content:
          workspace.locale === 'en'
            ? `Folder \`${parsed.target}\` disconnected from AI references.`
            : `Pasta \`${parsed.target}\` desconectada das referências da IA.`,
      });
    } else {
      aiHistory.push({ role: 'assistant', content: res.message });
    }
    persistAiSession();
    renderAIMessages();
    return true;
  }

  aiForm.addEventListener('submit', (event: SubmitEvent) => {
    event.preventDefault();
    const prompt = aiInput.value.trim();
    if (!prompt || aiStreaming) {
      return;
    }
    if (prompt.startsWith('/')) {
      void handleAiSlashCommand(prompt).then((handled) => {
        if (!handled) {
          runAiTurn({ prompt });
        }
      });
      return;
    }
    runAiTurn({ prompt });
  });

  // Splitter vertical esquerdo (bloqueado quando colapsado)
  let dragging = false;

  splitter.addEventListener('pointerdown', (event: PointerEvent) => {
    if (shellLayout.leftCollapsed) {
      return;
    }
    dragging = true;
    splitter.classList.add('sd-splitter--dragging');
    splitter.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  splitter.addEventListener('pointermove', (event: PointerEvent) => {
    if (!dragging || shellLayout.leftCollapsed) {
      return;
    }
    const shellLeft = shell.getBoundingClientRect().left;
    shellLayout = resizeLeftSidebar(shellLayout, event.clientX - shellLeft);
    renderLayout();
  });

  function stopDragging(event: PointerEvent): void {
    if (!dragging) {
      return;
    }
    dragging = false;
    splitter.classList.remove('sd-splitter--dragging');
    if (splitter.hasPointerCapture(event.pointerId)) {
      splitter.releasePointerCapture(event.pointerId);
    }
  }

  splitter.addEventListener('pointerup', stopDragging);
  splitter.addEventListener('pointercancel', stopDragging);

  splitter.addEventListener('keydown', (event: KeyboardEvent) => {
    if (shellLayout.leftCollapsed) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      shellLayout = resizeLeftSidebar(shellLayout, shellLayout.leftWidth - 16);
      renderLayout();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      shellLayout = resizeLeftSidebar(shellLayout, shellLayout.leftWidth + 16);
      renderLayout();
    }
  });

  // Splitter vertical direito de Layouts (simétrico ao esquerdo; bloqueado quando retraído)
  let draggingRight = false;

  rightSplitter.addEventListener('pointerdown', (event: PointerEvent) => {
    if (shellLayout.rightCollapsed) {
      return;
    }
    draggingRight = true;
    rightSplitter.classList.add('sd-splitter--dragging');
    rightSplitter.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  rightSplitter.addEventListener('pointermove', (event: PointerEvent) => {
    if (!draggingRight || shellLayout.rightCollapsed) {
      return;
    }
    const shellRight = shell.getBoundingClientRect().right;
    shellLayout = resizeRightSidebar(shellLayout, shellRight - event.clientX);
    renderLayout();
  });

  function stopDraggingRight(event: PointerEvent): void {
    if (!draggingRight) {
      return;
    }
    draggingRight = false;
    rightSplitter.classList.remove('sd-splitter--dragging');
    if (rightSplitter.hasPointerCapture(event.pointerId)) {
      rightSplitter.releasePointerCapture(event.pointerId);
    }
  }

  rightSplitter.addEventListener('pointerup', stopDraggingRight);
  rightSplitter.addEventListener('pointercancel', stopDraggingRight);

  rightSplitter.addEventListener('keydown', (event: KeyboardEvent) => {
    if (shellLayout.rightCollapsed) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      shellLayout = resizeRightSidebar(shellLayout, shellLayout.rightWidth + 16);
      renderLayout();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      shellLayout = resizeRightSidebar(shellLayout, shellLayout.rightWidth - 16);
      renderLayout();
    }
  });

  syncSelectedLayoutWithActiveSlide();
  renderAll();
  if (workspaceStore.migratedFromIndexedDb) {
    showToast(
      workspace.locale === 'en'
        ? 'Presentations migrated from browser to local workspace folder + SQLite.'
        : 'Apresentações migradas do navegador para a pasta local + SQLite.',
    );
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  void mountStudio(appRoot);
}
