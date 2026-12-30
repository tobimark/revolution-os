import { WAREHOUSES } from '../model';
import { BUILDING_SCALE } from '../building-scale';
export type CampusLayer = 'ground' | 'facilities' | 'vegetation' | 'vehicles' | 'distant';
export type CampusLayers = Record<CampusLayer, boolean>;
export const DEFAULT_CAMPUS_LAYERS: CampusLayers = { ground: true, facilities: true, vegetation: true, vehicles: true, distant: true };
export const CAMPUS_LAYER_LABELS: Record<CampusLayer, string> = { ground: 'Ground & roads', facilities: 'Facilities', vegetation: 'Landscaping', vehicles: 'Vehicles', distant: 'Surroundings' };
// Source dimensions are the same architectural envelope used to build the shells.
export const ENVELOPE = {
  minX: Math.min(...WAREHOUSES.map(w => w.x - w.width / 2)), maxX: Math.max(...WAREHOUSES.map(w => w.x + w.width / 2)),
  rear: Math.min(...WAREHOUSES.map(w => w.z - w.depth / 2)), front: Math.max(...WAREHOUSES.map(w => w.z + w.depth / 2)),
};
export const SITE = { left: ENVELOPE.minX - 39, right: ENVELOPE.maxX + 39, rear: ENVELOPE.rear - 29, front: ENVELOPE.front + 74, y: .045 };
export const ROAD = { west: ENVELOPE.minX - 14, east: ENVELOPE.maxX + 14, rear: ENVELOPE.rear - 13, front: ENVELOPE.front + 54, width: 12 };
export const DOCK_BAYS = WAREHOUSES.flatMap(w => Array.from({ length: w.docks }, (_, i) => ({
  id: `${w.id}-${i + 1}`, warehouseId: w.id, door: i,
  x: w.x + (-24 + i * 48 / (w.docks - 1)) * BUILDING_SCALE, z: w.z + w.depth / 2 + 1.65,
  width: 3.6, length: 18,
})));
// Stable dispatch-ready poses; local +Z is the cab/forward direction, trailer rear faces -Z.
export const CAMPUS_VEHICLES = [
  { id: 'CAMPUS-TRUCK-01', bayId: '03-3', x: DOCK_BAYS[2].x, z: DOCK_BAYS[2].z, yaw: 0, routeId: 'dock-west' },
  { id: 'CAMPUS-TRUCK-02', bayId: '02-7', x: DOCK_BAYS[15].x, z: DOCK_BAYS[15].z, yaw: 0, routeId: 'dock-central' },
  { id: 'CAMPUS-TRUCK-03', bayId: 'WAIT-02', x: ROAD.east + 14, z: 4, yaw: 0, routeId: 'waiting' },
];
// Centreline topology only; a future controller must generate swept-path-safe turn curves
// and a reversing manoeuvre before driving the articulated rigs along these links.
export const CAMPUS_ROUTES = {
  'dock-west': [[-24, ROAD.front], [DOCK_BAYS[2].x, ROAD.front], [DOCK_BAYS[2].x, DOCK_BAYS[2].z + 15]],
  'dock-central': [[24, ROAD.front], [DOCK_BAYS[15].x, ROAD.front], [DOCK_BAYS[15].x, DOCK_BAYS[15].z + 15]],
  waiting: [[ROAD.east, ROAD.front], [ROAD.east, 31], [ROAD.east + 14, 31], [ROAD.east + 14, 19]],
  ring: [[ROAD.west, ROAD.front], [ROAD.east, ROAD.front], [ROAD.east, ROAD.rear], [ROAD.west, ROAD.rear], [ROAD.west, ROAD.front]],
  entry: [[-24, SITE.front + 10], [-24, ROAD.front], [ROAD.west, ROAD.front]],
  exit: [[ROAD.east, ROAD.front], [24, ROAD.front], [24, SITE.front + 10]],
};
