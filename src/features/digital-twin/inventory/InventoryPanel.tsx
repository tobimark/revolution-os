import type { EntitySelection, InventoryData } from '../../../../shared/twin/inventory';
import type { ExecutionRun } from '../../../../shared/twin/execution';
import type { WarehouseId } from '../../../logistics-model/model';
import { Boxes, MapPin, Package, ScanSearch } from 'lucide-react';
import { WorkspacePanel } from '../shell/WorkspacePanel';
import { Button } from '../ui/controls';
import { InventorySearch } from './InventorySearch';
import { LocationDrawer } from './LocationDrawer';
import { WarehouseDrawer } from './WarehouseDrawer';
import { entityName } from '../scene/sceneAdapter';
import { useInventorySelection } from './useInventorySelection';

type Select = (selection: EntitySelection) => void;

/** 库存查询：库存摘要 → 库区 / 货架筛选 → 货位查询。货位详情在「选中对象」面板中展示。 */
export function InventoryPanel({ closing, data, selection, onSelect, onInspect }: {
  closing?: boolean; data: InventoryData; selection: EntitySelection; onSelect: Select; onInspect: Select;
}) {
  const { location, areaLabel, rackUnits, rackLocations } = useInventorySelection(data, selection);
  return <WorkspacePanel title="Inventory" closing={closing}
    subtitle={`Warehouse ${location.warehouseId} · ${areaLabel} · ${rackUnits} / ${rackLocations.length} occupied`}
    footer={<>
      <p className="ui-caption inventory-footer-caption">Selected · {entityName(data, selection)}</p>
      <Button variant="primary" onClick={() => onInspect(selection)}>
        <ScanSearch size={15} strokeWidth={1.8} aria-hidden="true" />Inspect item
      </Button>
    </>}>
    <InventorySearch data={data} selection={selection} onSelect={onSelect} onInspect={onInspect} />
  </WorkspacePanel>;
}

/** 对象详情：托盘 / 容器 / 货位 / 货架区域；返回库存查询时不清空选择。 */
export function ObjectPanel({ closing, data, selection, onSelect, onChange, canEdit, reservations, onBack }: {
  closing?: boolean; data: InventoryData; selection: EntitySelection; onSelect: Select;
  onChange: (next: InventoryData, message: string) => void; canEdit: boolean;
  reservations?: ExecutionRun['reservations']; onBack: () => void;
}) {
  const { location, atLocation, unit } = useInventorySelection(data, selection);
  const drill = selection.kind === 'handlingUnit'
    ? <Button variant="primary" onClick={() => onSelect({ kind: 'location', id: location.id })}>
      <MapPin size={15} strokeWidth={1.8} aria-hidden="true" />{unit?.transit ? 'View source location' : 'View location'}
    </Button>
    : selection.kind === 'location' && atLocation
      ? <Button variant="primary" onClick={() => onSelect({ kind: 'handlingUnit', id: atLocation.id })}>
        <Package size={15} strokeWidth={1.8} aria-hidden="true" />View pallet {atLocation.id}
      </Button>
      : null;
  return <WorkspacePanel title="Selected item" closing={closing} subtitle={entityName(data, selection)}
    back={{ label: 'Back to inventory', onClick: onBack }}
    footer={drill ?? <p className="ui-caption inventory-footer-caption">
      {canEdit ? 'Changes are validated before saving.' : 'Read-only during simulation.'}
    </p>}>
    <LocationDrawer reservations={reservations} data={data} selection={selection} onSelect={onSelect} onChange={onChange} canEdit={canEdit} />
  </WorkspacePanel>;
}

/** 仓库详情：容量 / 占用 / 空闲 / 在途 / 库存来源，并可进入本仓库存查询。 */
export function WarehousePanel({ closing, warehouseId, data, onInventory }: {
  closing?: boolean; warehouseId: WarehouseId; data: InventoryData; onInventory: () => void;
}) {
  return <WorkspacePanel title="Warehouse details" closing={closing} subtitle={`Warehouse ${warehouseId} · Capacity and utilization`}
    footer={<>
      <p className="ui-caption inventory-footer-caption">Warehouse {warehouseId}</p>
      <Button variant="primary" onClick={onInventory}>
        <Boxes size={15} strokeWidth={1.8} aria-hidden="true" />Browse inventory
      </Button>
    </>}>
    <WarehouseDrawer warehouseId={warehouseId} data={data} />
  </WorkspacePanel>;
}
