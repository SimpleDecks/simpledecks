import type { Diagnostic } from '../domain/index.js';
import type { SourceRangeMatch } from '../editor/source-locator.js';

export interface CodeEditorSurface {
  readonly root: HTMLDivElement;
  readonly titleEl: HTMLSpanElement;
  readonly syncChipEl: HTMLSpanElement;
  readonly filebarExtraEl: HTMLDivElement;
  readonly readOnlyBannerEl: HTMLDivElement;
  readonly readOnlyTextEl: HTMLSpanElement;
  readonly customizeBtn: HTMLButtonElement;
  readonly saveBtn: HTMLButtonElement;
  readonly insertImageBtn: HTMLButtonElement;
  readonly imageUploadInput: HTMLInputElement;
  readonly undoBtn: HTMLButtonElement;
  readonly redoBtn: HTMLButtonElement;
  readonly diagBadgeEl: HTMLSpanElement;
  readonly textarea: HTMLTextAreaElement;
  readonly diagnosticsEl: HTMLDivElement;
  setValue(content: string): void;
  setHighlightedLines(lines: readonly number[], syncLabel?: string | null): void;
  revealRange(match: SourceRangeMatch, syncLabel: string | null): void;
  clearHighlight(): void;
  setReadOnly(readOnly: boolean, noticeText?: string, customizeLabel?: string): void;
  renderDiagnostics(
    diagnostics: readonly Diagnostic[],
    labels: { readonly zeroLabel: string; readonly countLabel: string },
  ): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

export function createCodeEditorSurface(): CodeEditorSurface {
  const root = el('div', 'sd-panel-editor');

  const filebar = el('div', 'sd-editor-filebar');
  const titleEl = el('span', 'sd-editor-title');
  const syncChipEl = el('span', 'sd-editor-sync-chip');
  syncChipEl.hidden = true;
  const filebarExtraEl = el('div', 'sd-editor-actions');
  filebar.append(titleEl, syncChipEl, filebarExtraEl);

  const readOnlyBannerEl = el('div', 'sd-readonly-banner');
  readOnlyBannerEl.hidden = true;
  const readOnlyTextEl = el('span', 'sd-readonly-banner-text');
  const customizeBtn = el('button', 'sd-menu-btn sd-menu-btn--primary');
  customizeBtn.type = 'button';
  readOnlyBannerEl.append(readOnlyTextEl, customizeBtn);

  const toolbar = el('div', 'sd-editor-toolbar');
  const actions = el('div', 'sd-editor-actions');

  const saveBtn = el('button', 'sd-menu-btn sd-menu-btn--subtle');
  saveBtn.type = 'button';
  const insertImageBtn = el('button', 'sd-menu-btn sd-menu-btn--subtle');
  insertImageBtn.type = 'button';
  const imageUploadInput = el('input');
  imageUploadInput.type = 'file';
  imageUploadInput.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
  imageUploadInput.hidden = true;
  const undoBtn = el('button', 'sd-menu-btn sd-menu-btn--subtle');
  undoBtn.type = 'button';
  const redoBtn = el('button', 'sd-menu-btn sd-menu-btn--subtle');
  redoBtn.type = 'button';
  const diagBadgeEl = el('span', 'sd-diag-badge');

  actions.append(saveBtn, insertImageBtn, imageUploadInput, undoBtn, redoBtn, diagBadgeEl);
  toolbar.append(actions);

  const codeStage = el('div', 'sd-editor-code-stage');
  const backdrop = el('pre', 'sd-editor-backdrop');
  backdrop.setAttribute('aria-hidden', 'true');
  const textarea = el('textarea', 'sd-editor-textarea');
  textarea.spellcheck = false;
  codeStage.append(backdrop, textarea);

  const diagnosticsEl = el('div', 'sd-editor-diagnostics');
  diagnosticsEl.hidden = true;

  root.append(filebar, readOnlyBannerEl, toolbar, codeStage, diagnosticsEl);

  let highlightedLines: readonly number[] = [];

  /**
   * Garante que a caixa do backdrop tenha exatamente a mesma largura útil
   * (`clientWidth`) e altura (`clientHeight`) do `<textarea>` — descontando a
   * barra de rolagem vertical — para que quebras de linha (`pre-wrap`) fiquem
   * 100% alinhadas pixel a pixel entre destaque e texto editável.
   */
  function syncBackdropMetrics(): void {
    if (textarea.clientWidth > 0) {
      const targetWidth = `${textarea.clientWidth}px`;
      if (backdrop.style.width !== targetWidth) {
        backdrop.style.width = targetWidth;
      }
    }
    if (textarea.clientHeight > 0) {
      const targetHeight = `${textarea.clientHeight}px`;
      if (backdrop.style.height !== targetHeight) {
        backdrop.style.height = targetHeight;
      }
    }
  }

  function syncBackdropScroll(): void {
    syncBackdropMetrics();
    backdrop.scrollTop = textarea.scrollTop;
    backdrop.scrollLeft = textarea.scrollLeft;
  }

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      syncBackdropScroll();
    });
    ro.observe(textarea);
  }

  function renderBackdrop(): void {
    backdrop.replaceChildren();
    if (highlightedLines.length === 0) {
      return;
    }
    syncBackdropMetrics();
    const highlightSet = new Set(highlightedLines);
    const lines = textarea.value.split('\n');
    const frag = document.createDocumentFragment();

    for (let i = 0; i < lines.length; i += 1) {
      const lineNum = i + 1;
      const lineText = lines[i] ?? '';
      const suffix = i < lines.length - 1 ? '\n' : '';
      if (highlightSet.has(lineNum)) {
        const mark = document.createElement('span');
        mark.className = 'sd-code-hl';
        mark.dataset['line'] = String(lineNum);
        // Linha vazia destacada precisa de um espaço para manter altura visual
        mark.textContent = lineText.length > 0 ? lineText : ' ';
        frag.append(mark);
        if (suffix) {
          frag.append(document.createTextNode(suffix));
        }
      } else {
        frag.append(document.createTextNode(lineText + suffix));
      }
    }

    // Garante que o scrollHeight do backdrop nunca seja menor que o do textarea no final do arquivo
    frag.append(document.createTextNode('\n '));

    backdrop.append(frag);
    syncBackdropScroll();
  }

  textarea.addEventListener('scroll', syncBackdropScroll);
  textarea.addEventListener('input', () => {
    if (highlightedLines.length > 0) {
      highlightedLines = [];
      backdrop.replaceChildren();
      syncChipEl.hidden = true;
    }
  });

  function setValue(content: string): void {
    if (textarea.value !== content) {
      textarea.value = content;
    }
    if (highlightedLines.length > 0) {
      renderBackdrop();
    }
  }

  function setHighlightedLines(lines: readonly number[], syncLabel?: string | null): void {
    highlightedLines = lines;
    renderBackdrop();
    if (syncLabel && syncLabel.trim().length > 0) {
      syncChipEl.textContent = syncLabel;
      syncChipEl.hidden = false;
    } else {
      syncChipEl.hidden = true;
    }
  }

  function revealRange(match: SourceRangeMatch, syncLabel: string | null): void {
    setHighlightedLines(match.matchedLines, syncLabel);

    const len = textarea.value.length;
    const safeStart = Math.max(0, Math.min(len, match.startOffset));
    const safeEnd = Math.max(safeStart, Math.min(len, match.endOffset));
    if (typeof textarea.setSelectionRange === 'function') {
      try {
        textarea.setSelectionRange(safeStart, safeEnd);
      } catch {
        // Ignora caso o textarea esteja oculto em ambientes de teste
      }
    }

    // Rola prioritariamente para a primeira linha do range principal (match.startLine)
    const primaryEl =
      backdrop.querySelector<HTMLElement>(`.sd-code-hl[data-line="${match.startLine}"]`) ??
      backdrop.querySelector<HTMLElement>('.sd-code-hl');
    if (primaryEl && (primaryEl.offsetTop > 0 || match.startLine === 1)) {
      const targetScroll = Math.max(0, primaryEl.offsetTop - Math.max(40, textarea.clientHeight * 0.28));
      textarea.scrollTop = targetScroll;
      syncBackdropScroll();
    } else if (match.startLine > 1) {
      const approxLineHeight = 20.15;
      const targetScroll = Math.max(
        0,
        (match.startLine - 1) * approxLineHeight - Math.max(40, textarea.clientHeight * 0.28),
      );
      textarea.scrollTop = targetScroll;
      syncBackdropScroll();
    }

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        syncBackdropScroll();
      });
    }
  }

  function clearHighlight(): void {
    if (highlightedLines.length > 0) {
      highlightedLines = [];
      backdrop.replaceChildren();
    }
    syncChipEl.hidden = true;
  }

  function setReadOnly(readOnly: boolean, noticeText?: string, customizeLabel?: string): void {
    textarea.readOnly = readOnly;
    saveBtn.disabled = readOnly;
    insertImageBtn.disabled = readOnly;
    if (readOnly) {
      undoBtn.disabled = true;
      redoBtn.disabled = true;
    }
    readOnlyBannerEl.hidden = !readOnly;
    if (readOnly) {
      if (noticeText !== undefined) {
        readOnlyTextEl.textContent = noticeText;
      }
      if (customizeLabel !== undefined) {
        customizeBtn.textContent = customizeLabel;
      }
    }
  }

  function renderDiagnostics(
    diagnostics: readonly Diagnostic[],
    labels: { readonly zeroLabel: string; readonly countLabel: string },
  ): void {
    const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
    const total = diagnostics.length;

    diagBadgeEl.className = 'sd-diag-badge';
    if (errorCount > 0) {
      diagBadgeEl.classList.add('sd-diag-badge--error');
      diagBadgeEl.textContent = `${total} ${labels.countLabel}`;
    } else if (total > 0) {
      diagBadgeEl.classList.add('sd-diag-badge--warn');
      diagBadgeEl.textContent = `${total} ${labels.countLabel}`;
    } else {
      diagBadgeEl.textContent = labels.zeroLabel;
    }

    diagnosticsEl.replaceChildren();
    if (total === 0) {
      diagnosticsEl.hidden = true;
      return;
    }

    diagnosticsEl.hidden = false;
    for (const diag of diagnostics) {
      const item = el(
        'div',
        diag.severity === 'error'
          ? 'sd-diag-item sd-diag-item--error'
          : 'sd-diag-item sd-diag-item--warning',
      );
      const loc =
        diag.slideIndex !== null
          ? `S${diag.slideIndex + 1}:L${diag.line} [${diag.code}]`
          : `L${diag.line} [${diag.code}]`;
      item.append(el('strong', undefined, loc), el('span', undefined, diag.message));
      diagnosticsEl.append(item);
    }
  }

  return {
    root,
    titleEl,
    syncChipEl,
    filebarExtraEl,
    readOnlyBannerEl,
    readOnlyTextEl,
    customizeBtn,
    saveBtn,
    insertImageBtn,
    imageUploadInput,
    undoBtn,
    redoBtn,
    diagBadgeEl,
    textarea,
    diagnosticsEl,
    setValue,
    setHighlightedLines,
    revealRange,
    clearHighlight,
    setReadOnly,
    renderDiagnostics,
  };
}
