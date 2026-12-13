import type { DeckDocument, LsdLayout } from '../domain/index.js';
import {
  attachStageScaler,
  getVirtualSlideDimensions,
  renderSlideToElement,
} from './slide-renderer.js';

export type PresentationKeyAction =
  | { readonly type: 'goto'; readonly index: number }
  | { readonly type: 'exit' }
  | { readonly type: 'toggle-help' }
  | { readonly type: 'noop' };

export function resolvePresentationKeyAction(
  key: string,
  currentIndex: number,
  totalSlides: number,
): PresentationKeyAction {
  if (totalSlides <= 0) {
    return key === 'Escape' || key === 'q' || key === 'Q'
      ? { type: 'exit' }
      : { type: 'noop' };
  }

  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
    case ' ':
    case 'l':
    case 'j':
    case 'PageDown': {
      const next = Math.min(totalSlides - 1, currentIndex + 1);
      return next !== currentIndex ? { type: 'goto', index: next } : { type: 'noop' };
    }
    case 'ArrowLeft':
    case 'ArrowUp':
    case 'h':
    case 'k':
    case 'PageUp': {
      const prev = Math.max(0, currentIndex - 1);
      return prev !== currentIndex ? { type: 'goto', index: prev } : { type: 'noop' };
    }
    case 'Home': {
      return currentIndex !== 0 ? { type: 'goto', index: 0 } : { type: 'noop' };
    }
    case 'End': {
      const last = totalSlides - 1;
      return currentIndex !== last ? { type: 'goto', index: last } : { type: 'noop' };
    }
    case 'Escape':
    case 'q':
    case 'Q': {
      return { type: 'exit' };
    }
    case '?': {
      return { type: 'toggle-help' };
    }
    default:
      return { type: 'noop' };
  }
}

export interface PresentationLaunchOptions {
  readonly deck: DeckDocument;
  readonly layouts: Readonly<Record<string, LsdLayout>>;
  readonly fallbackLayout: LsdLayout;
  readonly initialSlideIndex: number;
  readonly onSlideChange?: (index: number) => void;
  readonly onExit?: () => void;
}

export interface PresentationSession {
  readonly close: () => void;
  readonly goTo: (index: number) => void;
}

export function startPresentation(
  options: PresentationLaunchOptions,
  doc: Document = document,
): PresentationSession {
  const { deck, layouts, fallbackLayout, onSlideChange, onExit } = options;
  const totalSlides = deck.slides.length;
  let currentIndex = Math.max(0, Math.min(totalSlides - 1, options.initialSlideIndex));
  let closed = false;
  let disconnectScaler: (() => void) | null = null;
  let helpTimer: ReturnType<typeof setTimeout> | undefined;

  const overlay = doc.createElement('div');
  overlay.className = 'sd-present-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Modo Apresentação em Tela Cheia');

  const viewport = doc.createElement('div');
  viewport.className = 'sd-present-viewport';

  const hud = doc.createElement('div');
  hud.className = 'sd-present-hud';

  const counter = doc.createElement('span');
  counter.className = 'sd-present-counter';

  const prevBtn = doc.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'sd-present-btn';
  prevBtn.textContent = '←';
  prevBtn.setAttribute('aria-label', 'Slide anterior');

  const nextBtn = doc.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'sd-present-btn';
  nextBtn.textContent = '→';
  nextBtn.setAttribute('aria-label', 'Próximo slide');

  const helpBtn = doc.createElement('button');
  helpBtn.type = 'button';
  helpBtn.className = 'sd-present-btn';
  helpBtn.textContent = '?';
  helpBtn.setAttribute('aria-label', 'Mostrar atalhos');

  const exitBtn = doc.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'sd-present-btn';
  exitBtn.textContent = 'Sair (Esc)';

  hud.append(prevBtn, counter, nextBtn, helpBtn, exitBtn);

  const helpToast = doc.createElement('div');
  helpToast.className = 'sd-present-help';
  helpToast.hidden = true;
  helpToast.textContent =
    'Próximo: → ↓ Espaço l j  ·  Anterior: ← ↑ h k  ·  Sair: Esc ou q  ·  Ajuda: ?';

  overlay.append(viewport, hud, helpToast);
  doc.body.append(overlay);

  const dims = getVirtualSlideDimensions(deck.meta.aspectRatio);

  function renderCurrent(): void {
    if (disconnectScaler) {
      disconnectScaler();
      disconnectScaler = null;
    }
    const slide = deck.slides[currentIndex];
    if (!slide) {
      return;
    }
    const layout = layouts[slide.layoutRef] ?? fallbackLayout;
    const canvas = renderSlideToElement({
      slide,
      layout,
      meta: deck.meta,
      doc,
    });
    viewport.replaceChildren(canvas);
    disconnectScaler = attachStageScaler(viewport, canvas, dims.width, dims.height);
    counter.textContent = `${currentIndex + 1} / ${totalSlides}`;
    prevBtn.disabled = currentIndex <= 0;
    nextBtn.disabled = currentIndex >= totalSlides - 1;
  }

  function showHelpBriefly(): void {
    helpToast.hidden = false;
    if (helpTimer !== undefined) {
      clearTimeout(helpTimer);
    }
    helpTimer = setTimeout(() => {
      helpToast.hidden = true;
    }, 3000);
  }

  function goTo(index: number): void {
    const clamped = Math.max(0, Math.min(totalSlides - 1, index));
    if (clamped === currentIndex) {
      return;
    }
    currentIndex = clamped;
    renderCurrent();
    onSlideChange?.(currentIndex);
  }

  function handleKeyDown(event: KeyboardEvent): void {
    const action = resolvePresentationKeyAction(event.key, currentIndex, totalSlides);
    if (action.type === 'noop') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    if (action.type === 'goto') {
      goTo(action.index);
    } else if (action.type === 'toggle-help') {
      showHelpBriefly();
    } else if (action.type === 'exit') {
      close();
    }
  }

  function handleFullscreenChange(): void {
    if (!closed && doc.fullscreenElement !== overlay) {
      // Se o usuário saiu do fullscreen via Esc do navegador, fechamos o overlay
      close();
    }
  }

  function close(): void {
    if (closed) {
      return;
    }
    closed = true;
    if (helpTimer !== undefined) {
      clearTimeout(helpTimer);
    }
    if (disconnectScaler) {
      disconnectScaler();
      disconnectScaler = null;
    }
    doc.removeEventListener('keydown', handleKeyDown, true);
    doc.removeEventListener('fullscreenchange', handleFullscreenChange);
    overlay.remove();
    if (doc.fullscreenElement === overlay && typeof doc.exitFullscreen === 'function') {
      void doc.exitFullscreen().catch(() => {});
    }
    onExit?.();
  }

  prevBtn.addEventListener('click', () => goTo(currentIndex - 1));
  nextBtn.addEventListener('click', () => goTo(currentIndex + 1));
  helpBtn.addEventListener('click', showHelpBriefly);
  exitBtn.addEventListener('click', close);

  doc.addEventListener('keydown', handleKeyDown, true);

  renderCurrent();

  // Tenta entrar em Fullscreen nativo (mantendo o overlay funcionando mesmo se bloqueado)
  if (typeof overlay.requestFullscreen === 'function') {
    void overlay
      .requestFullscreen()
      .then(() => {
        if (!closed) {
          doc.addEventListener('fullscreenchange', handleFullscreenChange);
        }
      })
      .catch(() => {
        // Fallback silencioso: overlay já ocupa 100vw × 100vh
      });
  }

  return { close, goTo };
}
