import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCampus } from '../src/logistics-model/model.ts';
import { BUILDING } from '../src/logistics-model/building-scale.ts';
import { RACK, ROW_CENTERS, PAIR_CLEARANCE_DEPTH, RACK_BLOCKS, BAY_PITCH } from '../src/logistics-model/rack-layout.ts';
import { defaultCargo } from '../src/logistics-model/cargo-layout.ts';
import { TRUCK, aisleFor, maxTruckLift, availableTruckLift } from '../src/logistics-model/reach-truck.ts';

const previousDocument = globalThis.document;
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, fillText() {} }) }) };
const campus = createCampus(), truck = campus.forklift;
after(() => { campus.dispose(); if (previousDocument) globalThis.document = previousDocument; else delete globalThis.document; });
const near = (a, b, label = '') => assert.ok(Math.abs(a - b) < 1e-4, `${label}: ${a} vs ${b}`);
const finish = () => { truck.step(10000); campus.root.updateMatrixWorld(true); };
const recordFor = slot => campus.inventory.find(record => record.slot.id === slot.id);
const matrixFor = handle => { const m = new THREE.Matrix4(); handle.mesh.getMatrixAt(handle.index, m); return m; };

test('reference-based truck and forks have actual metre dimensions and fit the narrowest aisle', () => {
  truck.reset(); campus.root.updateMatrixWorld(true);
  for (const fork of truck.forks) {
    const size = new THREE.Box3().setFromObject(fork).getSize(new THREE.Vector3());
    near(size.x, 1.15, 'tine length'); near(size.z, .1, 'tine width'); near(size.y, .04, 'tine thickness');
  }
  const size = new THREE.Box3().setFromObject(truck.vehicle).getSize(new THREE.Vector3());
  near(size.z, 1.27, 'body width'); near(size.x, 2.37, 'retracted overall length');
  for (const record of campus.inventory) {
    const aisle = aisleFor(record.slot);
    const available = (record.slot.row === 0 && record.slot.face === 0) || (record.slot.row === 7 && record.slot.face === 1) ? BUILDING.width / 2 - .16 - Math.abs(ROW_CENTERS[record.slot.row]) - PAIR_CLEARANCE_DEPTH / 2 : 3.5;
    assert.ok(available > 2 * Math.hypot(TRUCK.rear, TRUCK.width / 2), 'truck turning envelope fits');
    assert.ok(Number.isFinite(aisle.aisleX));
  }
});

test('every existing layer is really picked from its instances, staged at floor height, then restored', () => {
  for (let level = 0; level < RACK.levels.length; level++) {
    truck.reset(); const slot = { ...defaultCargo(), level, support: RACK.levels[level] };
    const record = campus.inventory.find(item => item.slot.row === slot.row && item.slot.face === slot.face && item.slot.block === slot.block && item.slot.bay === slot.bay && item.slot.level === level && item.slot.slot === 0 && item.slot.warehouse === '02');
    truck.select(record.slot.id); const before = record.handles.map(matrixFor);
    truck.command({ serial: level, action: 'pick' });
    let maximum = 0, carried = false;
    for (let i = 0; i < 6000 && truck.snapshot().state === 'running'; i++) { truck.step(.05); maximum = Math.max(maximum, truck.pose.lift); carried ||= record.status === 'forks'; }
    assert.equal(truck.snapshot().state, 'staged'); assert.ok(carried);
    assert.ok(maximum >= RACK.levels[level] + TRUCK.deckUnderside + .119);
    for (const handle of record.handles) near(new THREE.Vector3().setFromMatrixScale(matrixFor(handle)).length(), 0, 'source load hidden');
    campus.root.updateMatrixWorld(true);
    const payload = campus.root.getObjectByName(`handled-cargo-${record.slot.id}`);
    near(payload.getWorldPosition(new THREE.Vector3()).y, BUILDING.floorY, 'staged pallet touches floor');
    truck.command({ serial: level + 10, action: 'return' }); finish();
    assert.equal(record.status, 'rack'); assert.equal(truck.snapshot().state, 'idle');
    record.handles.forEach((handle, index) => assert.ok(matrixFor(handle).equals(before[index]), 'original matrix restored exactly'));
    assert.equal(campus.root.getObjectByName(`handled-cargo-${record.slot.id}`), undefined);
  }
});

test('pause freezes the whole mechanism and reset restores stock even while carrying', () => {
  truck.reset(); truck.select(defaultCargo().id); truck.command({ serial: 1, action: 'pick' });
  while (!truck.snapshot().carrying && truck.snapshot().state === 'running') truck.step(.1);
  truck.command({ serial: 2, action: 'pause' }); const before = truck.snapshot(); truck.step(100);
  assert.deepEqual(truck.snapshot(), before); assert.equal(before.state, 'paused');
  truck.command({ serial: 3, action: 'resume' }); assert.equal(truck.snapshot().state, 'running');
  truck.command({ serial: 4, action: 'reset' });
  assert.equal(truck.snapshot().state, 'idle'); assert.equal(recordFor(defaultCargo()).status, 'rack');
  for (const handle of recordFor(defaultCargo()).handles) matrixFor(handle).elements.forEach((value, i) => near(value, handle.matrix.elements[i]));
});

test('future height reserve reaches 12 m without scaling the vehicle or exceeding roof clearance', () => {
  truck.reset(); truck.command({ serial: 1, action: 'manual', height: 12 }); finish(); near(truck.pose.lift, 12);
  const bounds = new THREE.Box3().setFromObject(truck.vehicle);
  assert.ok(bounds.max.y < BUILDING.eave - .3);
  near(truck.vehicle.scale.x, 1); near(truck.forks[0].scale.x, 1.15);
  assert.ok(maxTruckLift([0, 3.2, 10]) > 12.2, 'capacity expands with future level data');
  assert.ok(availableTruckLift([0, 7, 14], 20) >= 16.2, 'taller building and rack configuration expands the mechanism');
  const future = availableTruckLift([0, 12, 18], 20);
  assert.ok(future + Math.max(3.4, (future - 2.4) / 3 + .2) - 2.2 <= 20 + 1e-5, 'future extended mast stays below its configured ceiling');
  truck.reset(); const record = recordFor(defaultCargo()); const oldSupport = record.slot.support;
  const matrices = record.handles.map(handle => handle.matrix.clone());
  record.handles.forEach(handle => { handle.matrix.elements[13] += 10 - oldSupport; handle.mesh.setMatrixAt(handle.index, handle.matrix); handle.mesh.instanceMatrix.needsUpdate = true; });
  record.slot.support = 10;
  truck.command({ serial: 2, action: 'pick' }); finish(); assert.equal(record.status, 'staged');
  truck.command({ serial: 3, action: 'return' }); finish(); assert.equal(record.status, 'rack');
  record.slot.support = oldSupport; record.handles.forEach((handle, i) => { handle.matrix = matrices[i]; }); truck.reset();
});

test('routes to rear, outer and opposite-facing racks avoid walls, rack bodies and central columns', () => {
  const samples = [
    { row: 0, face: 0, block: 0 }, { row: 7, face: 1, block: 0 },
    { row: 3, face: 1, block: 0 }, { row: 4, face: 0, block: 1 },
  ];
  for (const sample of samples) {
    truck.reset(); const record = campus.inventory.find(item => item.slot.warehouse === '02' && item.slot.row === sample.row && item.slot.face === sample.face && item.slot.block === sample.block && item.slot.level === 4);
    truck.select(record.slot.id); truck.command({ serial: 1, action: 'pick' });
    let crosses = false;
    while (truck.snapshot().state === 'running') {
      truck.step(.15); campus.root.updateMatrixWorld(true);
      const body = new THREE.Box3().setFromObject(truck.vehicle.getObjectByName('lower-chassis'));
      assert.ok(body.min.x > -BUILDING.width / 2 + .16 && body.max.x < BUILDING.width / 2 - .16, 'chassis stays within walls');
      for (const pair of ROW_CENTERS) for (const block of RACK_BLOCKS) {
        const obstacle = new THREE.Box3(new THREE.Vector3(pair - PAIR_CLEARANCE_DEPTH / 2, BUILDING.floorY, block.start - .3), new THREE.Vector3(pair + PAIR_CLEARANCE_DEPTH / 2, BUILDING.floorY + 8, block.start + block.bays * BAY_PITCH + .3));
        assert.ok(!body.intersectsBox(obstacle), 'chassis does not drive through racking');
      }
      if (Math.abs(truck.pose.z) < .5) {
        crosses = true;
        const columns = Array.from({ length: 9 }, (_, i) => (-29.3 + i * 58.6 / 8) * 3 / 3.4);
        assert.ok(columns.every(x => Math.abs(truck.pose.x - x) > 1), 'central column bypass clearance');
      }
    }
    if (sample.block === 0) assert.ok(crosses);
    assert.equal(record.status, 'staged');
    campus.root.updateMatrixWorld(true);
    const staged = new THREE.Box3().setFromObject(campus.root.getObjectByName(`handled-cargo-${record.slot.id}`));
    assert.ok(staged.min.x > -BUILDING.width / 2 + .16 && staged.max.x < BUILDING.width / 2 - .16, 'staged cargo remains inside warehouse walls');
  }
  truck.reset();
});

test('front rollers clear rack footplates during low-level insertion, and side warehouses use correct coordinates', () => {
  truck.reset();
  const record = campus.inventory.find(item => item.slot.warehouse === '02' && item.slot.row === 3 && item.slot.face === 1 && item.slot.level === 0 && item.slot.block === 1 && item.slot.bay === 7 && item.slot.slot === 0);
  truck.select(record.slot.id); truck.command({ serial: 1, action: 'pick' });
  const rackGroup = campus.root.getObjectByName('warehouse-02').getObjectByName('pallet-racking');
  const feet = [];
  rackGroup.traverse(mesh => {
    if (!(mesh instanceof THREE.InstancedMesh) || mesh.material.color.getHexString() !== '8f9d9e') return;
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++) {
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(i, matrix);
      const box = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld.clone().multiply(matrix));
      if (Math.abs(box.max.y - box.min.y - .028) < 1e-5) feet.push(box);
    }
  });
  while (truck.snapshot().state === 'running') {
    truck.step(.1); campus.root.updateMatrixWorld(true);
    for (const wheel of truck.wheels.slice(0, 2)) {
      const bounds = new THREE.Box3().setFromObject(wheel);
      assert.ok(feet.every(foot => !bounds.intersectsBox(foot)), 'front roller does not cut through a rack footplate');
    }
  }
  for (const warehouse of ['03', '01']) {
    truck.reset(); truck.select(defaultCargo(warehouse).id); truck.command({ serial: 1, action: 'pick' }); finish();
    assert.equal(truck.snapshot().warehouse, warehouse); assert.equal(truck.snapshot().state, 'staged');
    const worldX = campus.root.getObjectByName(`warehouse-${warehouse}`).position.x;
    const payload = campus.root.getObjectByName(`handled-cargo-${defaultCargo(warehouse).id}`);
    near(payload.getWorldPosition(new THREE.Vector3()).x, worldX + 1.35);
    truck.command({ serial: 2, action: 'return' }); finish(); assert.equal(truck.snapshot().state, 'idle');
  }
  truck.reset();
});
