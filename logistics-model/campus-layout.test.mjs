import test from 'node:test';
import assert from 'node:assert/strict';
import { WAREHOUSES, DOCK } from '../src/logistics-model/model.ts';
import { BUILDING } from '../src/logistics-model/building-scale.ts';
import { ENVELOPE, SITE, ROAD, DOCK_BAYS, CAMPUS_VEHICLES, CAMPUS_ROUTES } from '../src/logistics-model/campus/layout.ts';
test('all loading bays follow real door centers and leave a clear maneuvering apron', () => {
  assert.equal(DOCK_BAYS.length, WAREHOUSES.reduce((n, w) => n + w.docks, 0));
  for (const bay of DOCK_BAYS) {
    const w = WAREHOUSES.find(w => w.id === bay.warehouseId);
    assert.ok(bay.x - bay.width / 2 > w.x - w.width / 2);
    assert.ok(bay.x + bay.width / 2 < w.x + w.width / 2);
    assert.ok(bay.z > w.z + w.depth / 2);
    assert.ok(ROAD.front - ROAD.width / 2 - (bay.z + bay.length) >= 28);
    assert.ok(bay.width > DOCK.truckWidth);
  }
  assert.ok(BUILDING.floorY - SITE.y > 1 && BUILDING.floorY - SITE.y < 1.3);
});
test('dispatch poses are unique, inside the site, and clear of warehouse and circulation lanes', () => {
  assert.equal(new Set(CAMPUS_VEHICLES.map(v => v.id)).size, 3);
  for (const v of CAMPUS_VEHICLES) {
    assert.ok(CAMPUS_ROUTES[v.routeId]);
    assert.ok(v.x - 1.5 > SITE.left && v.x + 1.5 < SITE.right);
    assert.ok(v.z > ENVELOPE.front || v.x > ENVELOPE.maxX + 2);
    if (v.bayId.startsWith('WAIT')) assert.ok(v.x - 1.5 > ROAD.east + ROAD.width / 2);
    else assert.ok(v.z + 15.1 < ROAD.front - ROAD.width / 2);
  }
  for (const [x, z] of CAMPUS_ROUTES.ring) {
    assert.ok(x >= SITE.left && x <= SITE.right && z >= SITE.rear && z <= SITE.front);
    assert.ok(x < ENVELOPE.minX || x > ENVELOPE.maxX || z < ENVELOPE.rear || z > ENVELOPE.front);
  }
});

