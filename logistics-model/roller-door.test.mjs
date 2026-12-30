import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCampus, DOCK } from '../src/logistics-model/model.ts';
import { BUILDING } from '../src/logistics-model/building-scale.ts';

const previousDocument = globalThis.document;
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, fillText() {} }) }) };
const campus = createCampus(); campus.root.updateMatrixWorld(true);
after(() => { campus.dispose(); if (previousDocument) globalThis.document = previousDocument; else delete globalThis.document; });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} vs ${b}`);
const selected = campus.doors.find(door => door.warehouse === '02' && door.number === 4);
const boxes = mesh => {
  mesh.geometry.computeBoundingBox();
  return Array.from({ length: mesh.count }, (_, i) => {
    const matrix = new THREE.Matrix4(); mesh.getMatrixAt(i, matrix);
    return mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld.clone().multiply(matrix));
  });
};
function reset() { campus.doors.forEach(door => door.command('close')); campus.stepDoors(4); campus.root.updateMatrixWorld(true); }

test('all 27 doors have real facade openings, with no front columns blocking them', () => {
  assert.equal(campus.doors.length, 27);
  for (const door of campus.doors) {
    const building = campus.root.getObjectByName(`warehouse-${door.warehouse}`);
    const center = door.group.getWorldPosition(new THREE.Vector3());
    const opening = new THREE.Box3(new THREE.Vector3(center.x - 1.499, BUILDING.floorY + .02, BUILDING.depth / 2 - .85), new THREE.Vector3(center.x + 1.499, BUILDING.floorY + DOCK.clearHeight - .02, BUILDING.depth / 2 + .14));
    for (const name of ['facade', 'front-columns']) building.getObjectByName(name).traverse(mesh => {
      if (mesh instanceof THREE.InstancedMesh) for (const box of boxes(mesh)) assert.ok(!opening.intersectsBox(box), `${door.group.name}: clear opening obstructed`);
    });
  }
});

test('opening feeds fixed-height slats upward and fully clears the opening', () => {
  reset(); const rollBefore = selected.roll.rotation.x;
  selected.command('open'); selected.step(2); campus.root.updateMatrixWorld(true);
  near(selected.snapshot().progress, .5); assert.equal(selected.snapshot().state, 'opening');
  const visible = boxes(selected.curtain).filter(box => box.max.y - box.min.y > 1e-6);
  near(Math.min(...visible.map(box => box.min.y)), BUILDING.floorY + (DOCK.clearHeight + .08) / 2);
  assert.ok(visible.length < 40 && visible.length > 0);
  assert.ok(visible.filter(box => Math.abs(box.max.y - box.min.y - DOCK.clearHeight / 40) < 1e-5).length >= visible.length - 1, 'slats retain their height, except the one entering the head pocket');
  selected.step(2); campus.root.updateMatrixWorld(true);
  assert.equal(selected.snapshot().state, 'open');
  assert.ok(boxes(selected.curtain).every(box => box.max.y - box.min.y < 1e-6));
  assert.ok(selected.bottomRail.position.y - .035 >= BUILDING.floorY + DOCK.clearHeight);
  assert.notEqual(selected.roll.rotation.x, rollBefore); assert.ok(selected.roll.scale.y > .11);
});

test('pause and reverse preserve the current position and close exactly at the threshold', () => {
  reset(); selected.command('open'); selected.step(1.5);
  const before = selected.snapshot().progress;
  selected.command('pause'); selected.step(20); near(selected.snapshot().progress, before); assert.equal(selected.snapshot().state, 'paused');
  selected.command('close'); near(selected.snapshot().progress, before);
  selected.step(.1); assert.ok(selected.snapshot().progress < before); assert.equal(selected.snapshot().state, 'closing');
  selected.step(10); near(selected.snapshot().progress, 0); assert.equal(selected.snapshot().state, 'closed');
  near(selected.bottomRail.position.y - .035, BUILDING.floorY);
});

test('commands isolate a single door, support all nine, and retain state through view changes', () => {
  reset(); campus.commandDoors({ serial: 1, warehouse: '02', door: 4, action: 'open' }); campus.stepDoors(4);
  assert.equal(campus.doors.filter(door => door.snapshot().state === 'open').length, 1);
  campus.commandDoors({ serial: 2, warehouse: '03', door: null, action: 'open' }); campus.stepDoors(4);
  assert.equal(campus.doors.filter(door => door.snapshot().state === 'open').length, 10);
  campus.update(false, true, true); assert.ok(!selected.group.visible); near(selected.snapshot().progress, 1);
  campus.update(true, false, false); assert.ok(selected.group.visible); near(selected.snapshot().progress, 1);
  reset(); selected.command('open'); selected.step(100); near(selected.snapshot().progress, 1);
});
