import type { EntitySelection, InventoryData, Location, RackLocation } from '../../shared/twin/inventory';
import { RACK, RACK_BLOCKS, ROW_CENTERS, palletSlotZ, rackBayCenter, rackFaceCenters } from './rack-layout';
import { STAGING_LOCATIONS } from './staging-layout';

export const PREVIOUS_LAYOUT_ID = 'logistics-racks-2500x1200-v1';
export const LAYOUT_ID = 'logistics-racks-staging-lanes-v3';
export const rackId = (warehouse: string, row: number, face: number, block: number) => `RACK-${warehouse}-${String(row + 1).padStart(2, '0')}${face ? 'B' : 'A'}-${block ? 'F' : 'R'}`;
export function generateLocations(warehouses: readonly string[] = ['03', '02', '01']): RackLocation[] {
  return warehouses.flatMap(warehouseId => ROW_CENTERS.flatMap((pair, row) => RACK_BLOCKS.flatMap((block, blockIndex) => rackFaceCenters(pair).flatMap((faceX, face) =>
    Array.from({ length: block.bays }, (_, bay) => RACK.levels.flatMap((support, level) => Array.from({ length: RACK.palletsPerBay }, (_, slot) => {
      const code = `${warehouseId}-${String(row + 1).padStart(2, '0')}${face ? 'B' : 'A'}-${blockIndex ? 'F' : 'R'}${String(bay + 1).padStart(2, '0')}-L${level + 1}-P${slot + 1}`;
      return {
        kind: 'rack', id: `LOC-${code}`, code, warehouseId, rackId: rackId(warehouseId, row, face, blockIndex), row, face, block: blockIndex, bay, level, slot,
        position: { x: faceX, y: RACK.floorY + support, z: palletSlotZ(rackBayCenter(block.start, bay), slot) },
        size: { width: RACK.pallet.width, depth: RACK.frameDepth, height: 1.6 }, capacity: 1, disabled: false,
        source: '布局配置 v1 · 米制建模，现场尺寸待核实',
      } satisfies RackLocation;
    }))).flat()
  ))));
}
export const RACK_LOCATIONS = generateLocations();
export const LOCATIONS: Location[] = [...RACK_LOCATIONS, ...STAGING_LOCATIONS];
export const LOCATION_BY_ID = new Map(LOCATIONS.map(location => [location.id, location]));
export function selectionLocation(data: InventoryData, selection: EntitySelection): Location | undefined {
  if (selection.kind === 'handlingUnit') { const unit = data.handlingUnits.find(unit => unit.id === selection.id); return LOCATION_BY_ID.get(unit?.locationId ?? unit?.transit?.fromId ?? ''); }
  if (selection.kind === 'rack') return RACK_LOCATIONS.filter(location => location.rackId === selection.id).at(-1);
  if (selection.kind === 'stagingArea') return STAGING_LOCATIONS.find(location => location.areaId === selection.id);
  return LOCATION_BY_ID.get(selection.id);
}
export const locationAreaId = (location: Location) => location.kind === 'rack' ? location.rackId : location.areaId;
