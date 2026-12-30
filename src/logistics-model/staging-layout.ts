import type { StagingArea, StagingLocation } from '../../shared/twin/inventory';
import { BUILDING, BUILDING_SCALE } from './building-scale';

// Project-specific floor staging: 3 lanes x 4 deep, accessed from warehouse side.
// The 1.09 m gaps between areas are clearance, NOT forklift aisles.
// Keep transverse travel aisle and dock apron outside these marked zones.
export const STAGING = { width: 4.2, depth: 4.9, lanes: 3, laneDepth: 4, slots: 12, slotSpacing: 1.35, depthSpacing: 1.15, centerZ: 31.8, crossAisleZ: 27.4 } as const;
export const doorId = (warehouse: string, number: number) => `DOOR-${warehouse}-${String(number + 1).padStart(2, '0')}`;
export const stagingAreaId = (warehouse: string, number: number) => `STAGE-${warehouse}-${String(number + 1).padStart(2, '0')}`;
export const doorX = (number: number) => (-24 + number * 6) * BUILDING_SCALE;
export const STAGING_AREAS: StagingArea[] = ['03', '02', '01'].flatMap(warehouseId => Array.from({ length: 9 }, (_, doorNumber) => {
  const id = stagingAreaId(warehouseId, doorNumber);
  return { id, warehouseId, doorId: doorId(warehouseId, doorNumber), doorNumber,
    name: `${warehouseId} 仓 ${String(doorNumber + 1).padStart(2, '0')} 号门暂存区`,
    position: { x: doorX(doorNumber), y: BUILDING.floorY, z: STAGING.centerZ },
    size: { width: STAGING.width, depth: STAGING.depth }, capacity: STAGING.slots,
    locationIds: Array.from({ length: STAGING.slots }, (_, slot) => `LOC-${id}-C${slot % STAGING.lanes + 1}-D${Math.floor(slot / STAGING.lanes) + 1}`) };
}));
export const STAGING_LOCATIONS: StagingLocation[] = STAGING_AREAS.flatMap(area => area.locationIds.map((id, slot) => ({
  kind: 'staging', id, code: id.slice(4), warehouseId: area.warehouseId, areaId: area.id, doorId: area.doorId, slot,
  lane: slot % STAGING.lanes, depthIndex: Math.floor(slot / STAGING.lanes), accessFrom: 'warehouse',
  position: { x: area.position.x + (slot % STAGING.lanes - (STAGING.lanes - 1) / 2) * STAGING.slotSpacing, y: BUILDING.floorY,
    z: area.position.z + (Math.floor(slot / STAGING.lanes) - (STAGING.laneDepth - 1) / 2) * STAGING.depthSpacing },
  size: { width: 1, depth: 1.2, height: 1.6 }, capacity: 1, disabled: false,
  source: '门前密集暂存 v3 · 每门 3 列 × 4 深，仓内侧存取，模型设计尺寸待现场核实',
})));
