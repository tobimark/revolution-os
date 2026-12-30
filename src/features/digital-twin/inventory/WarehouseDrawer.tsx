import type { InventoryData } from '../../../../shared/twin/inventory';
import { WAREHOUSES } from '../../../logistics-model/model';
import type { WarehouseId } from '../../../logistics-model/model';
import { Section, Stat, StatusBadge } from '../ui/controls';
import { english } from '../ui/english';
import { warehouseSummary } from './useInventorySelection';

const time = (value: string) => new Date(value).toLocaleString('en-GB', { hour12: false });

/** 仓库详情：容量 / 占用 / 空闲 / 在途 / 库存来源，与库存查询共用同一口径。 */
export function WarehouseDrawer({ warehouseId, data }: { warehouseId: WarehouseId; data: InventoryData }) {
  const warehouse = WAREHOUSES.find(item => item.id === warehouseId)!;
  const summary = warehouseSummary(data, warehouseId);
  const ratio = summary.capacity ? (summary.stored / summary.capacity) * 100 : 0;
  const occupancy = ratio === 0 ? '0' : ratio < 0.1 ? '<0.1' : ratio < 1 ? ratio.toFixed(1) : Math.round(ratio).toLocaleString('en-US');
  const meterWidth = ratio === 0 ? 0 : Math.max(ratio, 2);
  return <section className="warehouse-summary" aria-label="Warehouse details">
    <div className="warehouse-head">
      <span className="warehouse-number" aria-hidden="true">{warehouseId}</span>
      <div className="warehouse-heading">
        <strong>Warehouse {warehouseId}</strong>
        <p className="ui-caption">{warehouse.width.toFixed(2)} × {warehouse.depth.toFixed(2)} m · {summary.capacity.toLocaleString('en-US')} locations</p>
      </div>
      <StatusBadge tone={ratio >= 90 ? 'warning' : 'neutral'}>{occupancy}% full</StatusBadge>
    </div>

    <div className="inventory-summary">
      <Stat label="Capacity" value={summary.capacity.toLocaleString('en-US')} />
      <Stat label="Occupied" value={summary.stored.toLocaleString('en-US')} />
      <Stat label="Free" value={(summary.capacity - summary.stored).toLocaleString('en-US')} />
    </div>
    <div className="inventory-meter" role="progressbar" aria-label="Warehouse occupancy" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(ratio.toFixed(1))}>
      <i style={{ width: `${meterWidth}%` }} />
    </div>

    <Section title="Storage breakdown">
      <dl className="ui-dl">
        <dt>Rack slots</dt><dd>{summary.rackOccupied.toLocaleString('en-US')} / {summary.rackCapacity.toLocaleString('en-US')} occupied</dd>
        <dt>Dock staging</dt><dd>{summary.stagingOccupied} / {summary.stagingCapacity} occupied · {summary.stagingAreas.length} doors</dd>
        <dt>In transit</dt><dd>{summary.inTransit.toLocaleString('en-US')} pallets</dd>
        <dt>Quality holds</dt><dd>{summary.frozenRecords}</dd>
        <dt>Source</dt><dd>{english(data.source.name)}</dd>
        <dt>Updated</dt><dd>{time(data.source.updatedAt)}</dd>
      </dl>
    </Section>

    <p className="ui-caption">Browse inventory in this warehouse while keeping your current selection and camera view.</p>
  </section>;
}
