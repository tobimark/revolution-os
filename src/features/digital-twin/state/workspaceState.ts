import { useCallback, useMemo, useRef, useState } from 'react';
import { executionLocked } from '../../../../shared/twin/execution';
import type { ExecutionRun } from '../../../../shared/twin/execution';
import type { Confirmation } from '../ui/surfaces';

/** 一级业务模式：与顶部导航一一对应。 */
export type WorkspaceMode = 'overview' | 'inventory' | 'planning' | 'simulation' | 'scene';
/** 当前右侧主业务工作面板；同一时间只允许一个。 */
export type WorkspacePanel =
  | 'inventory' | 'object' | 'warehouse' | 'planning' | 'simulation'
  | 'events' | 'history' | 'data' | 'generator' | 'reference' | 'scene' | null;
export type PanelState = 'open' | 'closed';
export type NoticeState = { message: string; warning?: boolean } | null;

export interface WorkspaceUiState {
  activeMode: WorkspaceMode;
  activePanel: WorkspacePanel;
  panelState: PanelState;
  immersiveMode: boolean;
  activePanelView: string | null;
  notificationState: NoticeState;
  popover: boolean;
  confirmation: Confirmation | null;
  setMode: (mode: WorkspaceMode) => void;
  setPanel: (panel: WorkspacePanel) => void;
  closePanel: () => void;
  requestClosePanel: () => void;
  setPanelView: (view: string | null) => void;
  enterImmersive: () => void;
  exitImmersive: () => void;
  toggleImmersive: () => void;
  notify: (message: string, warning?: boolean) => void;
  dismissNotice: () => void;
  setPopover: (open: boolean) => void;
  confirm: (confirmation: Confirmation | null) => void;
  /** 面板内表单注册“未保存修改”，关闭时走统一确认。 */
  setPanelDirty: (panel: WorkspacePanel, dirty: boolean) => void;
  panelDirty: (panel: WorkspacePanel) => boolean;
}

/**
 * 工作区 UI 状态集中管理：业务组件只读取并派发，不各自保存主面板/导航状态。
 * 关闭面板不等于清空业务数据；未提交表单通过 dirty 注册走统一确认。
 */
export function useWorkspaceState(initialMode: WorkspaceMode = 'overview'): WorkspaceUiState {
  const [activeMode, setActiveMode] = useState<WorkspaceMode>(initialMode);
  const [activePanel, setActivePanelState] = useState<WorkspacePanel>(null);
  const [activePanelView, setActivePanelView] = useState<string | null>(null);
  const setPanelView = useCallback((view: string | null) => setActivePanelView(view), []);
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [notificationState, setNotificationState] = useState<NoticeState>(null);
  const [popover, setPopover] = useState(false);
  const [confirmation, confirm] = useState<Confirmation | null>(null);
  const dirty = useRef<Partial<Record<Exclude<WorkspacePanel, null>, boolean>>>({});
  const immersiveSnapshot = useRef<WorkspacePanel>(null);

  const notify = useCallback((message: string, warning = false) => {
    setNotificationState(message ? { message, warning } : null);
  }, []);
  const dismissNotice = useCallback(() => setNotificationState(null), []);

  const setPanel = useCallback((panel: WorkspacePanel) => {
    setActivePanelState(panel);
    setActivePanelView(null);
    setPopover(false);
    confirm(null);
  }, []);

  const setPanelDirty = useCallback((panel: WorkspacePanel, value: boolean) => {
    if (!panel) return;
    dirty.current[panel] = value;
  }, []);
  const panelDirty = useCallback((panel: WorkspacePanel) => Boolean(panel && dirty.current[panel]), []);

  const closePanel = useCallback(() => {
    if (activePanel) dirty.current[activePanel] = false;
    setActivePanelState(null);
    setActivePanelView(null);
  }, [activePanel]);

  /** 关闭前检查未保存表单：统一确认规则，取消则留在面板。 */
  const requestClosePanel = useCallback(() => {
    if (!activePanel) return;
    if (!dirty.current[activePanel]) { setActivePanelState(null); setActivePanelView(null); return; }
    confirm({
      title: 'Discard unsaved changes?',
      description: 'Closing this panel will discard changes to the current form. Saved data will be kept.',
      label: 'Discard changes',
      action: () => { dirty.current[activePanel] = false; setActivePanelState(null); setActivePanelView(null); },
    });
  }, [activePanel]);

  const setMode = useCallback((mode: WorkspaceMode) => {
    setActiveMode(mode);
    setPopover(false);
    confirm(null);
    setActivePanelView(null);
  }, []);

  const enterImmersive = useCallback(() => {
    if (immersiveMode) return;
    immersiveSnapshot.current = activePanel;
    setPanel(null);
    setImmersiveMode(true);
  }, [activePanel, immersiveMode, setPanel]);

  const exitImmersive = useCallback(() => {
    if (!immersiveMode) return;
    setPanel(immersiveSnapshot.current);
    setImmersiveMode(false);
  }, [immersiveMode, setPanel]);

  const toggleImmersive = useCallback(() => {
    if (immersiveMode) exitImmersive(); else enterImmersive();
  }, [immersiveMode, enterImmersive, exitImmersive]);

  // 沉浸模式恢复时必须可直接访问；Escape 退出由外壳统一处理。
  const value = useMemo<WorkspaceUiState>(() => ({
    activeMode, activePanel, panelState: activePanel ? 'open' : 'closed',
    immersiveMode, activePanelView, notificationState, popover, confirmation,
    setMode, setPanel, closePanel, requestClosePanel, setPanelView,
    enterImmersive, exitImmersive, toggleImmersive, notify, dismissNotice, setPopover, confirm,
    setPanelDirty, panelDirty,
  }), [activeMode, activePanel, immersiveMode, activePanelView, notificationState,
    popover, confirmation, setMode, setPanel, closePanel,
    requestClosePanel, setPanelView, enterImmersive, exitImmersive, toggleImmersive, notify, dismissNotice, setPanelDirty, panelDirty]);
  return value;
}

export function workspacePermissions(run: ExecutionRun | null, businessActive: boolean) {
  const locked = executionLocked(run);
  return { canRead: true, canEdit: !locked && !businessActive, canExecute: !locked && !businessActive, canRestore: !locked };
}
