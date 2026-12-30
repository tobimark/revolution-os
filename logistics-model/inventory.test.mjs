import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { adjustQuantity, moveHandlingUnit, validateInventory } from '../shared/twin/inventory.ts';
import { LOCATIONS, LOCATION_BY_ID, LAYOUT_ID } from '../src/logistics-model/location-layout.ts';
import { sampleInventory } from '../src/logistics-model/inventory-data.ts';
import { createCampus, WAREHOUSES } from '../src/logistics-model/model.ts';
import { pickedEntity } from '../src/logistics-model/cargo-instance.ts';

const source = 'LOC-02-04B-F08-L5-P1', destination = 'LOC-02-04B-F08-L5-P2';
const previousDocument = globalThis.document;
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, fillText() {} }) }) };
const campus = createCampus(true);
after(() => { campus.dispose(); if (previousDocument) globalThis.document = previousDocument; else delete globalThis.document; });

test('all locations exist independently of inventory, including empty locations and three warehouses', () => {
  assert.equal(LOCATIONS.length, 8964); assert.equal(new Set(LOCATIONS.map(l => l.id)).size, 8964);
  for (const warehouse of ['01', '02', '03']) assert.equal(LOCATIONS.filter(l => l.warehouseId === warehouse).length, 2988);
  assert.equal(new Set(LOCATIONS.filter(l => l.kind === 'rack').map(l => l.rackId)).size, 96);
  assert.ok(LOCATION_BY_ID.has(destination));
  assert.equal(sampleInventory().handlingUnits.some(u => u.locationId === destination), false);
});

test('one pallet can hold multiple SKUs, and an empty pallet does not invent stock', () => {
  const data = sampleInventory();
  assert.equal(data.stock.filter(s => s.handlingUnitId === 'HU-0007').length, 2);
  assert.equal(data.stock.filter(s => s.handlingUnitId === 'HU-0010').length, 0);
  campus.syncInventory(data);
  assert.equal(campus.forklift, null); assert.equal(campus.unitHandles.size, 12);
  assert.equal(campus.unitHandles.get('HU-0010').length, 1);
});

test('all staging area borders and cells expose traceable 3D business identities', () => {
  const areas = new Set(), cells = new Set();
  campus.root.traverse(object => {
    for (const [index, entity] of (object.userData.entities ?? []).entries()) {
      if (entity?.kind === 'stagingArea') { areas.add(entity.id); assert.deepEqual(pickedEntity(object, index), entity); }
      if (entity?.kind === 'location' && entity.id.startsWith('LOC-STAGE-')) cells.add(entity.id);
    }
  });
  assert.equal(areas.size, 27); assert.equal(cells.size, 324);
  const data = moveHandlingUnit(sampleInventory(), 'HU-0001', 'LOC-STAGE-02-05-C1-D1', LOCATIONS);
  campus.syncInventory(data);
  for (const handle of campus.unitHandles.get('HU-0001')) assert.deepEqual(pickedEntity(handle.mesh, handle.index), { kind: 'handlingUnit', id: 'HU-0001' });
});

test('moving preserves identity, all stock and original data, and releases the source location', () => {
  const before = sampleInventory(), next = moveHandlingUnit(before, 'HU-0001', destination, LOCATIONS);
  assert.equal(before.handlingUnits.find(u => u.id === 'HU-0001').locationId, source);
  assert.equal(next.handlingUnits.find(u => u.id === 'HU-0001').locationId, destination);
  assert.equal(next.handlingUnits.some(u => u.locationId === source), false);
  assert.deepEqual(next.stock, before.stock); assert.equal(next.handlingUnits.length, before.handlingUnits.length);
  assert.equal(next.changes.at(-1).before, source); assert.equal(next.changes.at(-1).after, destination);
});

test('occupied, unknown, disabled and undersized destinations reject the whole move', () => {
  const data = sampleInventory(), original = structuredClone(data);
  assert.throws(() => moveHandlingUnit(data, 'HU-0001', 'LOC-02-04B-F08-L4-P2', LOCATIONS), /重复占位/);
  assert.throws(() => moveHandlingUnit(data, 'HU-0001', 'missing', LOCATIONS), /不存在/);
  const blocked = LOCATIONS.map(l => l.id === destination ? { ...l, disabled: true } : l);
  assert.throws(() => moveHandlingUnit(data, 'HU-0001', destination, blocked), /禁用/);
  const narrow = LOCATIONS.map(l => l.id === destination ? { ...l, size: { ...l.size, width: .8 } } : l);
  assert.throws(() => moveHandlingUnit(data, 'HU-0001', destination, narrow), /超出货位尺寸/);
  assert.deepEqual(data, original);
});

test('quantity changes update only the target stock record, and negative/nonfinite quantities fail', () => {
  const data = sampleInventory(), at = '2026-10-27T11:00:00+08:00';
  const next = adjustQuantity(data, 'INV-001', 720, LOCATIONS, at);
  assert.equal(next.stock[0].quantity, 720); assert.equal(next.stock[0].updatedAt, at);
  assert.equal(data.stock[0].quantity, 480); assert.deepEqual(next.stock.slice(1), data.stock.slice(1));
  assert.deepEqual(next.handlingUnits, data.handlingUnits);
  for (const quantity of [-1, NaN, Infinity]) assert.throws(() => adjustQuantity(data, 'INV-001', quantity, LOCATIONS), /有效的非负数/);
});

test('imports reject duplicate identities, orphan stock, incompatible units and layouts before application', () => {
  const cases = [
    [data => data.handlingUnits.push({ ...data.handlingUnits[0] }), /编号重复/],
    [data => { data.handlingUnits[1].locationId = source; }, /重复占位/],
    [data => { data.stock[0].handlingUnitId = 'missing'; }, /未知容器/],
    [data => { data.stock[0].productId = 'missing'; }, /未知 SKU/],
    [data => { data.stock[0].unit = 'kg'; }, /单位必须/],
    [data => { data.layoutId = 'other'; }, /布局版本/],
    [data => { data.stock[0].updatedAt = '2026-10-27'; }, /时区/],
  ];
  for (const [mutate, expected] of cases) { const candidate = sampleInventory(); mutate(candidate); assert.throws(() => validateInventory(candidate, LOCATIONS, LAYOUT_ID), expected); }
  const restored = validateInventory(JSON.parse(JSON.stringify(sampleInventory())), LOCATIONS, LAYOUT_ID);
  assert.deepEqual(restored, sampleInventory());
});

test('3D instances follow stable pallet identity across warehouses without duplicate source visuals', () => {
  const data = sampleInventory(); campus.syncInventory(data); campus.root.updateMatrixWorld(true);
  const oldMesh = campus.unitHandles.get('HU-0001')[0].mesh;
  const target = 'LOC-01-04B-F08-L5-P2';
  const next = moveHandlingUnit(data, 'HU-0001', target, LOCATIONS); campus.syncInventory(next); campus.root.updateMatrixWorld(true);
  assert.equal(campus.unitHandles.size, 12); assert.equal(oldMesh.parent.parent, null);
  const handle = campus.unitHandles.get('HU-0001')[0], matrix = new THREE.Matrix4();
  handle.mesh.getMatrixAt(handle.index, matrix); matrix.premultiply(handle.mesh.matrixWorld);
  const position = new THREE.Vector3().setFromMatrixPosition(matrix), location = LOCATION_BY_ID.get(target);
  assert.ok(Math.abs(position.x - location.position.x - WAREHOUSES.find(w => w.id === '01').x) < 1e-5);
  assert.ok(Math.abs(position.y - location.position.y) < 1e-5);
  assert.ok(Math.abs(position.z - location.position.z) < 1e-5);
  assert.deepEqual(pickedEntity(handle.mesh, handle.index), { kind: 'handlingUnit', id: 'HU-0001' });
});

test('zero stock removes only the cargo load; its empty pallet remains selectable', () => {
  campus.syncInventory(adjustQuantity(sampleInventory(), 'INV-001', 0, LOCATIONS));
  assert.equal(campus.unitHandles.get('HU-0001').length, 1);
  assert.equal(campus.unitHandles.size, 12);
  const handle = campus.unitHandles.get('HU-0001')[0];
  assert.deepEqual(pickedEntity(handle.mesh, handle.index), { kind: 'handlingUnit', id: 'HU-0001' });
});
