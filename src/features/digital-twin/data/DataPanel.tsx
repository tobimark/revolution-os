import type { ComponentProps } from 'react';
import { WorkspaceDialog } from '../shell/WorkspacePanel';
import { DataManagement } from './DataManagement';
import { InventoryGenerator } from '../inventory/InventoryGenerator';
import { Button } from '../ui/controls';
import { useWorkspaceUi } from '../state/workspaceUi';

type DataProps = ComponentProps<typeof DataManagement>;

/** 数据管理：模态配置对话框，内部单列滚动，底部固定完成操作。 */
export function DataPanel({ closing, ...props }: DataProps & { closing?: boolean }) {
  const ui = useWorkspaceUi();
  return <WorkspaceDialog title="Data manager" closing={closing}
    description="Manage local inventory, export snapshots and restore a saved run."
    footer={<Button variant="primary" onClick={ui.requestClosePanel}>Done</Button>}>
    <DataManagement {...props} />
  </WorkspaceDialog>;
}

/** 库存生成设置：独立配方对话框，取消或关闭都不写入库存。 */
export function GeneratorPanel({ closing, canEdit, ...props }: ComponentProps<typeof InventoryGenerator> & { closing?: boolean }) {
  const ui = useWorkspaceUi();
  return <WorkspaceDialog title="Inventory generator" closing={closing}
    description="Applying a new inventory replaces the current snapshot. You can undo the last change."
    footer={<>
      <Button onClick={ui.requestClosePanel}>Cancel</Button>
      <Button variant="primary" onClick={() => ui.setPanel('data')}>Back to data manager</Button>
    </>}>
    <InventoryGenerator canEdit={canEdit} {...props} />
  </WorkspaceDialog>;
}
