import type { EntitySelection, InventoryData } from '../../../../shared/twin/inventory';
import { selectionLocation } from '../../../logistics-model/location-layout';
import type { WarehouseId } from '../../../logistics-model/model';
/** Business identity is the bridge; UI and scene never maintain separate copies. */
export function resolveSceneSelection(data: InventoryData, entity: EntitySelection) {
  const location = selectionLocation(data, entity);
  return { entity, warehouseId: location?.warehouseId as WarehouseId | undefined };
}
export function entityName(data: InventoryData, entity: EntitySelection) {
  const location = selectionLocation(data, entity);
  if (entity.kind === 'handlingUnit') return `Pallet ${entity.id}`;
  if (entity.kind === 'rack' && location?.kind === 'rack') return `WH ${location.warehouseId} · Rack ${String(location.row + 1).padStart(2, '0')}${location.face ? 'B' : 'A'} · ${location.block ? 'Front' : 'Rear'}`;
  if (entity.kind === 'stagingArea') return `WH ${location?.warehouseId ?? ''} · Staging ${location?.kind === 'staging' ? location.doorId : ''}`;
  return `Location ${location?.code ?? entity.id}`;
}
