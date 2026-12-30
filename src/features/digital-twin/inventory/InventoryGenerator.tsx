import type { EntitySelection, InventoryData } from '../../../../shared/twin/inventory';
import { ScenarioGenerator } from '../data/ScenarioGenerator';

/**
 * 生成设置的容器适配层：只把库存生成表单接入数据管理对话框，
 * 配方草稿与生成逻辑仍由 ScenarioGenerator / featureDrafts 持有。
 */
export function InventoryGenerator({ canEdit, ...props }: {
  canEdit: boolean; data: InventoryData; warehouseId: string;
  onChange: (data: InventoryData, notice: string) => void; onSelect: (selection: EntitySelection) => void;
}) {
  return <ScenarioGenerator canEdit={canEdit} {...props} />;
}
