import { describe, expect, it } from 'vitest';
import {
  clampLeftSidebarWidth,
  clampRightSidebarWidth,
  createInitialShellState,
  getEffectiveLeftSidebarWidth,
  getEffectiveRightSidebarWidth,
  isLeftEditorVisible,
  isRightEditorVisible,
  resizeLeftSidebar,
  resizeRightSidebar,
  RIGHT_SIDEBAR_COLLAPSED_WIDTH,
  RIGHT_SIDEBAR_DEFAULT_WIDTH,
  RIGHT_SIDEBAR_MAX_WIDTH,
  RIGHT_SIDEBAR_MIN_WIDTH,
  selectLeftTab,
  selectRightTab,
  setLeftSidebarCollapsed,
  setRightSidebarCollapsed,
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  toggleLeftSidebarCollapsed,
  toggleRightSidebarCollapsed,
} from './shell-state.js';

describe('Estado simétrico das barras laterais esquerda (.mdx) e direita (.mdl) (Spec 04)', () => {
  it('inicia com a esquerda expandida na árvore de apresentações e a direita recolhida (palco limpo sem editores)', () => {
    const state = createInitialShellState();
    expect(state.leftTab).toBe('tree');
    expect(state.leftCollapsed).toBe(false);
    expect(getEffectiveLeftSidebarWidth(state)).toBe(SIDEBAR_DEFAULT_WIDTH);
    expect(isLeftEditorVisible(state)).toBe(false);

    expect(state.rightTab).toBe('tree');
    expect(state.rightCollapsed).toBe(true);
    expect(getEffectiveRightSidebarWidth(state)).toBe(RIGHT_SIDEBAR_COLLAPSED_WIDTH);
    expect(isRightEditorVisible(state)).toBe(false);
  });

  it('colapsa e redimensiona a barra esquerda preservando largura e expande ao selecionar aba da rail', () => {
    const resized = resizeLeftSidebar(createInitialShellState(), 390);
    expect(getEffectiveLeftSidebarWidth(resized)).toBe(390);

    const collapsed = toggleLeftSidebarCollapsed(resized);
    expect(collapsed.leftCollapsed).toBe(true);
    expect(getEffectiveLeftSidebarWidth(collapsed)).toBe(SIDEBAR_COLLAPSED_WIDTH);

    // Ignora resize quando colapsada
    expect(resizeLeftSidebar(collapsed, 480)).toEqual(collapsed);

    // Selecionar aba editor na rail já expande e ativa o editor esquerdo (.mdx)
    const openedEditor = selectLeftTab(collapsed, 'editor');
    expect(openedEditor.leftCollapsed).toBe(false);
    expect(openedEditor.leftTab).toBe('editor');
    expect(isLeftEditorVisible(openedEditor)).toBe(true);
    expect(getEffectiveLeftSidebarWidth(openedEditor)).toBe(390);

    expect(setLeftSidebarCollapsed(openedEditor, true).leftCollapsed).toBe(true);
    expect(clampLeftSidebarWidth(100)).toBe(SIDEBAR_MIN_WIDTH);
    expect(clampLeftSidebarWidth(1000)).toBe(SIDEBAR_MAX_WIDTH);
    expect(clampLeftSidebarWidth(Number.NaN)).toBe(SIDEBAR_DEFAULT_WIDTH);
  });

  it('permite abrir editores esquerdo (.mdx) e direito (.mdl) simultaneamente com comportamento simétrico', () => {
    let state = createInitialShellState();
    // Ignora resize direito enquanto retraído
    expect(resizeRightSidebar(state, 500)).toEqual(state);

    // Expande barra direita direto na aba Editor .mdl
    state = selectRightTab(state, 'editor');
    expect(state.rightCollapsed).toBe(false);
    expect(state.rightTab).toBe('editor');
    expect(isRightEditorVisible(state)).toBe(true);
    expect(isLeftEditorVisible(state)).toBe(false);

    // Abre também o editor esquerdo (.mdx) → ambos visíveis ao mesmo tempo
    state = selectLeftTab(state, 'editor');
    expect(isLeftEditorVisible(state)).toBe(true);
    expect(isRightEditorVisible(state)).toBe(true);

    // Redimensiona direita, recolhe e reabre preservando largura
    state = resizeRightSidebar(state, 520);
    expect(getEffectiveRightSidebarWidth(state)).toBe(520);

    state = toggleRightSidebarCollapsed(state);
    expect(state.rightCollapsed).toBe(true);
    expect(isRightEditorVisible(state)).toBe(false);
    expect(getEffectiveRightSidebarWidth(state)).toBe(RIGHT_SIDEBAR_COLLAPSED_WIDTH);

    state = setRightSidebarCollapsed(state, false);
    expect(getEffectiveRightSidebarWidth(state)).toBe(520);
    expect(isRightEditorVisible(state)).toBe(true);

    expect(clampRightSidebarWidth(120)).toBe(RIGHT_SIDEBAR_MIN_WIDTH);
    expect(clampRightSidebarWidth(1200)).toBe(RIGHT_SIDEBAR_MAX_WIDTH);
    expect(clampRightSidebarWidth(Number.NaN)).toBe(RIGHT_SIDEBAR_DEFAULT_WIDTH);
  });
});
