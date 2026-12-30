import { createContext, useContext, useEffect } from 'react';
import type { ReactNode } from 'react';
import type { WorkspaceUiState } from './workspaceState';

/** 业务面板读取统一工作区 UI 状态（面板视图、未保存提醒、通知）。 */
const WorkspaceUiContext = createContext<WorkspaceUiState | null>(null);

export function WorkspaceUiProvider({ value, children }: { value: WorkspaceUiState; children: ReactNode }) {
  return <WorkspaceUiContext.Provider value={value}>{children}</WorkspaceUiContext.Provider>;
}

export function useWorkspaceUi(): WorkspaceUiState {
  const value = useContext(WorkspaceUiContext);
  if (!value) throw new Error('Missing workspace context');
  return value;
}

/** 面板内表单把“存在未提交修改”同步给统一关闭规则。 */
export function usePanelDirty(dirty: boolean) {
  const ui = useWorkspaceUi();
  const { activePanel, setPanelDirty } = ui;
  useEffect(() => { setPanelDirty(activePanel, dirty); }, [activePanel, dirty, setPanelDirty]);
  useEffect(() => () => setPanelDirty(activePanel, false), [activePanel, setPanelDirty]);
}
