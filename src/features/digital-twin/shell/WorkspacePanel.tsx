import type { ReactNode } from 'react';
import { Dialog, PanelShell } from '../ui/surfaces';
import { useWorkspaceUi } from '../state/workspaceUi';

/** 统一右侧工作面板外壳：标题 / 副标题 / 返回 / 关闭 / 固定底部操作。 */
export function WorkspacePanel({ title, subtitle, back, footer, closing = false, className = '', children }: {
  title: string; subtitle?: ReactNode; back?: { label: string; onClick: () => void };
  footer?: ReactNode; closing?: boolean; className?: string; children: ReactNode;
}) {
  const ui = useWorkspaceUi();
  return <PanelShell title={title} subtitle={subtitle} back={back} footer={footer}
    onClose={ui.requestClosePanel} className={`${className} ${closing ? 'is-closing' : ''}`.trim()}>
    {children}
  </PanelShell>;
}

/** 统一模态配置对话框（数据管理、库存生成、参考照片）。 */
export function WorkspaceDialog({ title, description, footer, size, closing = false, children }: {
  title: string; description?: string; footer?: ReactNode; size?: 'wide'; closing?: boolean; children: ReactNode;
}) {
  const ui = useWorkspaceUi();
  return <Dialog title={title} description={description} footer={footer}
    onClose={ui.requestClosePanel} className={`${size === 'wide' ? 'is-wide' : ''} ${closing ? 'is-closing' : ''}`.trim()}>
    {children}
  </Dialog>;
}
