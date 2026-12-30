import type { InventoryData, Location, StagingLocation } from './inventory';

export const sameLane = (a: StagingLocation, b: StagingLocation) => a.areaId === b.areaId && a.lane === b.lane;
export function stagingBlockers(location: Location, locations: readonly Location[], occupied: ReadonlySet<string>): string[] {
  if (location.kind !== 'staging') return [];
  return locations.filter(l => l.kind === 'staging' && sameLane(l, location) && l.depthIndex < location.depthIndex && (occupied.has(l.id) || l.disabled)).map(l => l.id);
}
export function occupiedLocations(data: InventoryData) { return new Set(data.handlingUnits.flatMap(u => u.locationId === null ? [] : [u.locationId])); }
