export type SidebarPanelTabId = 'tree' | 'editor';

export const SIDEBAR_COLLAPSED_WIDTH = 44;
export const SIDEBAR_DEFAULT_WIDTH = 300;
export const SIDEBAR_MIN_WIDTH = 240;
export const SIDEBAR_MAX_WIDTH = 680;

export const RIGHT_SIDEBAR_COLLAPSED_WIDTH = 44;
export const RIGHT_SIDEBAR_DEFAULT_WIDTH = 360;
export const RIGHT_SIDEBAR_MIN_WIDTH = 240;
export const RIGHT_SIDEBAR_MAX_WIDTH = 680;

export interface ShellLayoutState {
  readonly leftTab: SidebarPanelTabId;
  readonly leftCollapsed: boolean;
  readonly leftWidth: number;
  readonly rightTab: SidebarPanelTabId;
  readonly rightCollapsed: boolean;
  readonly rightWidth: number;
}

export function createInitialShellState(): ShellLayoutState {
  return {
    leftTab: 'tree',
    leftCollapsed: false,
    leftWidth: SIDEBAR_DEFAULT_WIDTH,
    rightTab: 'tree',
    rightCollapsed: true,
    rightWidth: RIGHT_SIDEBAR_DEFAULT_WIDTH,
  };
}

export function clampLeftSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return SIDEBAR_DEFAULT_WIDTH;
  }
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, Math.round(width)));
}

export function clampRightSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return RIGHT_SIDEBAR_DEFAULT_WIDTH;
  }
  return Math.max(RIGHT_SIDEBAR_MIN_WIDTH, Math.min(RIGHT_SIDEBAR_MAX_WIDTH, Math.round(width)));
}

export function toggleLeftSidebarCollapsed(state: ShellLayoutState): ShellLayoutState {
  return {
    ...state,
    leftCollapsed: !state.leftCollapsed,
  };
}

export function setLeftSidebarCollapsed(
  state: ShellLayoutState,
  collapsed: boolean,
): ShellLayoutState {
  if (state.leftCollapsed === collapsed) {
    return state;
  }
  return {
    ...state,
    leftCollapsed: collapsed,
  };
}

export function selectLeftTab(
  state: ShellLayoutState,
  tab: SidebarPanelTabId,
): ShellLayoutState {
  return {
    ...state,
    leftTab: tab,
    leftCollapsed: false,
  };
}

export function resizeLeftSidebar(
  state: ShellLayoutState,
  proposedWidth: number,
): ShellLayoutState {
  if (state.leftCollapsed) {
    return state;
  }
  return {
    ...state,
    leftWidth: clampLeftSidebarWidth(proposedWidth),
  };
}

export function getEffectiveLeftSidebarWidth(state: ShellLayoutState): number {
  return state.leftCollapsed ? SIDEBAR_COLLAPSED_WIDTH : state.leftWidth;
}

export function toggleRightSidebarCollapsed(state: ShellLayoutState): ShellLayoutState {
  return {
    ...state,
    rightCollapsed: !state.rightCollapsed,
  };
}

export function setRightSidebarCollapsed(
  state: ShellLayoutState,
  collapsed: boolean,
): ShellLayoutState {
  if (state.rightCollapsed === collapsed) {
    return state;
  }
  return {
    ...state,
    rightCollapsed: collapsed,
  };
}

export function selectRightTab(
  state: ShellLayoutState,
  tab: SidebarPanelTabId,
): ShellLayoutState {
  return {
    ...state,
    rightTab: tab,
    rightCollapsed: false,
  };
}

export function resizeRightSidebar(
  state: ShellLayoutState,
  proposedWidth: number,
): ShellLayoutState {
  if (state.rightCollapsed) {
    return state;
  }
  return {
    ...state,
    rightWidth: clampRightSidebarWidth(proposedWidth),
  };
}

export function getEffectiveRightSidebarWidth(state: ShellLayoutState): number {
  return state.rightCollapsed ? RIGHT_SIDEBAR_COLLAPSED_WIDTH : state.rightWidth;
}

export function isLeftEditorVisible(state: ShellLayoutState): boolean {
  return !state.leftCollapsed && state.leftTab === 'editor';
}

export function isRightEditorVisible(state: ShellLayoutState): boolean {
  return !state.rightCollapsed && state.rightTab === 'editor';
}
