import type { Location, RackLocation } from '../../shared/twin/inventory';
import type { PlanningModel, Point2, TravelRoute } from '../../shared/twin/optimization';
import { BUILDING } from './building-scale';
import { PAIR_CLEARANCE_DEPTH, RACK, ROW_CENTERS } from './rack-layout';
import { STAGING } from './staging-layout';

function rackAccess(location: RackLocation) {
  const outward = location.face ? 1 : -1, edge = ROW_CENTERS[location.row] + outward * PAIR_CLEARANCE_DEPTH / 2;
  const outer = (location.row === 0 && !location.face) || (location.row === ROW_CENTERS.length - 1 && location.face);
  const aisleX = outer ? (edge + outward * (BUILDING.width / 2 - .16)) / 2 : edge + outward * RACK.clearAisle / 2;
  return { aisleX, point: [location.position.x + outward * 1.35, location.position.z] as Point2 };
}
function alongAisle(x: number, fromZ: number, toZ: number): Point2[] {
  if ((fromZ < -3.5 && toZ > 2.3) || (toZ < -3.5 && fromZ > 2.3)) {
    const bypass = x + (x > 0 ? -1.5 : 1.5);
    const forward: Point2[] = [[x, -3.5], [bypass, -3.5], [bypass, 2.3], [x, 2.3]];
    return [[x, fromZ], ...(fromZ < toZ ? forward : forward.reverse()), [x, toZ]];
  }
  return [[x, fromZ], [x, toZ]];
}
function toFront(location: Location): Point2[] {
  if (location.kind === 'staging') return [[location.position.x, location.position.z - 1.35], [location.position.x, STAGING.crossAisleZ]];
  const { aisleX, point } = rackAccess(location);
  return [point, ...alongAisle(aisleX, location.position.z, STAGING.crossAisleZ)];
}
function route(points: Point2[]): TravelRoute {
  const clean: Point2[] = [];
  for (const p of points) {
    const b = clean.at(-1); if (b && Math.hypot(p[0] - b[0], p[1] - b[1]) < 1e-8) continue;
    const a = clean.at(-2);
    if (a && b) { const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [p[0] - b[0], p[1] - b[1]];
      if (Math.abs(v1[0] * v2[1] - v1[1] * v2[0]) < 1e-8 && v1[0] * v2[0] + v1[1] * v2[1] > 0) clean.pop(); }
    clean.push([...p]);
  }
  const metres = clean.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - clean[i][0], p[1] - clean[i][1]), 0);
  return { points: clean, metres, turns: Math.max(0, clean.length - 2) };
}
export function createPlanningModel(warehouseId: string): PlanningModel {
  const start: Point2 = [0, STAGING.crossAisleZ];
  return { version: 'single-forklift-dense-staging-v2', warehouseId, start, emptySpeed: 1.4, loadedSpeed: 1, turnSeconds: 4,
    handlingSeconds(location) { const height = Math.max(0, location.position.y - BUILDING.floorY); return 18 + height / .65 + height / .48; },
    route(from, to) {
      if (to.warehouseId !== warehouseId || (from && from.warehouseId !== warehouseId)) throw new Error('当前路网不支持跨仓搬运');
      if (from?.id === to.id) return route([toFront(to)[0]]);
      if (from?.kind === 'rack' && to.kind === 'rack') {
        const a = rackAccess(from), b = rackAccess(to);
        if (Math.abs(a.aisleX - b.aisleX) < 1e-8) return route([a.point, ...alongAisle(a.aisleX, from.position.z, to.position.z), b.point]);
      }
      return route([...(from ? toFront(from) : [start]), ...toFront(to).reverse()]);
    },
  };
}
