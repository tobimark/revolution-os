import { useMemo } from 'react';
import { english } from '../ui/english';
import type { EntitySelection, InventoryData, Stock } from '../../../../shared/twin/inventory';
import { occupiedLocations, stagingBlockers } from '../../../../shared/twin/staging-access';
import { LOCATIONS, LOCATION_BY_ID, selectionLocation, locationAreaId } from '../../../logistics-model/location-layout';
import { STAGING_AREAS } from '../../../logistics-model/staging-layout';

export interface InventoryViewProps {
  data: InventoryData;
  selection: EntitySelection;
  onSelect: (selection: EntitySelection) => void;
}

/** 单仓容量 / 占用 / 在途 / 冻结：库存查询摘要与仓库详情共用同一口径。 */
export function warehouseSummary(data: InventoryData, warehouseId: string) {
  const rackLocations = LOCATIONS.filter(item => item.kind === 'rack' && item.warehouseId === warehouseId);
  const stagingLocations = LOCATIONS.filter(item => item.kind === 'staging' && item.warehouseId === warehouseId);
  const storedLocations = new Set(data.handlingUnits.flatMap(unit => (unit.locationId === null ? [] : [unit.locationId])));
  const units = data.handlingUnits.filter(unit => LOCATION_BY_ID.get(unit.locationId ?? unit.transit?.fromId ?? '')?.warehouseId === warehouseId);
  const stored = units.filter(unit => unit.locationId !== null).length;
  const unitIds = new Set(units.map(unit => unit.id));
  const frozenRecords = data.stock.filter(row => row.status === 'quarantine' && row.quantity > 0 && unitIds.has(row.handlingUnitId)).length;
  const rackOccupied = rackLocations.filter(item => storedLocations.has(item.id)).length;
  const stagingOccupied = stagingLocations.filter(item => storedLocations.has(item.id)).length;
  return {
    capacity: rackLocations.length + stagingLocations.length,
    rackCapacity: rackLocations.length, stagingCapacity: stagingLocations.length,
    rackOccupied, stagingOccupied,
    stored, inTransit: units.length - stored, pending: units.length,
    frozenRecords, stagingAreas: STAGING_AREAS.filter(area => area.warehouseId === warehouseId),
  };
}

export function useInventorySelection(data: InventoryData, selection: EntitySelection) {
  const location = selectionLocation(data, selection) ?? LOCATIONS.find(item => item.code === '02-04B-F08-L5-P1')!;
  const unitsByLocation = useMemo(() => new Map(data.handlingUnits.flatMap(unit => (unit.locationId === null ? [] : [[unit.locationId, unit] as const]))), [data]);
  const stockByUnit = useMemo(() => {
    const map = new Map<string, Stock[]>();
    for (const row of data.stock) {
      const rows = map.get(row.handlingUnitId) ?? [];
      rows.push(row);
      map.set(row.handlingUnitId, rows);
    }
    return map;
  }, [data]);
  const productNames = useMemo(() => new Map(data.products.map(product => [product.id, `${product.name} ${english(product.name)}`])), [data]);
  const occupied = useMemo(() => occupiedLocations(data), [data]);
  const blockers = stagingBlockers(location, LOCATIONS, occupied);
  const areaId = locationAreaId(location);
  const areaSelection: EntitySelection = { kind: location.kind === 'rack' ? 'rack' : 'stagingArea', id: areaId };
  const areaSelected = selection.kind === 'rack' || selection.kind === 'stagingArea';
  const unit = selection.kind === 'handlingUnit' ? data.handlingUnits.find(item => item.id === selection.id) : undefined;
  const atLocation = unitsByLocation.get(location.id);
  const rows = data.stock.filter(stock => stock.handlingUnitId === unit?.id);
  const rackLocations = LOCATIONS.filter(item => locationAreaId(item) === areaId);
  const warehouseLocations = LOCATIONS.filter(item => item.warehouseId === location.warehouseId);
  const warehouseUnits = data.handlingUnits.filter(item => LOCATION_BY_ID.get(item.locationId ?? item.transit?.fromId ?? '')?.warehouseId === location.warehouseId);
  const warehouseStored = warehouseUnits.filter(item => item.locationId !== null).length;
  const rackUnits = rackLocations.filter(item => unitsByLocation.has(item.id)).length;
  const rackFrozen = rackLocations.filter(item => {
    const holder = unitsByLocation.get(item.id);
    return Boolean(holder && (stockByUnit.get(holder.id) ?? []).some(stock => stock.status === 'quarantine' && stock.quantity > 0));
  }).length;
  const summary = warehouseSummary(data, location.warehouseId);
  const areaLabel = location.kind === 'rack'
    ? `Rack ${String(location.row + 1).padStart(2, '0')}${location.face ? 'B' : 'A'} · ${location.block ? 'Front' : 'Rear'}`
    : `Door ${location.doorId.slice(-2)} staging`;
  return {
    location, areaLabel, unitsByLocation, stockByUnit, productNames, occupied, blockers, areaId, areaSelection, areaSelected,
    unit, atLocation, rows, rackLocations, rackUnits, rackFrozen, warehouseLocations, warehouseUnits, warehouseStored, summary,
  };
}

/** 货位按钮的稳定状态色与状态名：空位 / 占用 / 含冻结库存。 */
export function locationState(holder: InventoryData['handlingUnits'][number] | undefined, stock: Stock[] | undefined) {
  if (!holder) return 'empty' as const;
  return (stock ?? []).some(row => row.status === 'quarantine' && row.quantity > 0) ? 'quarantine' as const : 'occupied' as const;
}
