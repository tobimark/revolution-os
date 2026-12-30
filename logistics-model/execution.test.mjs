import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { generateInventory } from '../shared/twin/generator.ts';
import { createWorkload, planMoves, inventoryFingerprint } from '../shared/twin/optimization.ts';
import { validateInventory } from '../shared/twin/inventory.ts';
import { advanceExecution, createExecution, executionCheckpoint, executionPose, pauseExecution, resumeExecution, restoreExecution, rollbackExecution, routePose } from '../shared/twin/execution.ts';
import { occupiedLocations } from '../shared/twin/staging-access.ts';
import { LOCATIONS, LAYOUT_ID } from '../src/logistics-model/location-layout.ts';
import { createPlanningModel } from '../src/logistics-model/warehouse-routing.ts';
import { parseInventory } from '../src/logistics-model/inventory-data.ts';
import { createCampus } from '../src/logistics-model/model.ts';

const model = createPlanningModel('02'), started = '2026-10-27T10:00:00+08:00';
const data = generateInventory({ version: 1, seed: 'execute-001', warehouseIds: ['02'], asOf: started, occupancyPercent: 15, stagingPercent: 50, skuCount: 5, distribution: 'uniform', quarantinePercent: 0 }, LOCATIONS, LAYOUT_ID);
const requests = createWorkload(data, LOCATIONS, { warehouseId: '02', count: 4, mode: 'mixed', seed: 'tasks' });
const comparison = planMoves(data, LOCATIONS, requests, model);
const create = (variant = comparison.recommended) => createExecution(data, comparison, variant, LOCATIONS, model, started, 'RUN-test');
const stepTo = (run, kind) => {
  const step = run.steps.find(s => s.kind === kind && s.seconds > run.elapsedSeconds);
  return advanceExecution(run, step.seconds - run.elapsedSeconds, LOCATIONS);
};

test('admission checks freshness, canonical paths and resource/position reservations', () => {
  const run = create(); assert.equal(run.tasks.length, 4); assert.equal(run.reservations.length, 8);
  assert.equal(new Set(run.reservations.map(r => r.locationId)).size, 8); assert.equal(run.resourceTaskId, run.plan.moves[0].requestId);
  const stale = structuredClone(data); stale.stock[0].quantity++;
  assert.throws(() => createExecution(stale, comparison, comparison.recommended, LOCATIONS, model, started), /库存已经变化/);
  const tampered = structuredClone(comparison); tampered[tampered.recommended].moves[0].loadedRoute.metres = 0;
  assert.throws(() => createExecution(data, tampered, tampered.recommended, LOCATIONS, model, started), /规划明细/);
  assert.deepEqual(run.inventory, data);
});
test('pick releases source, records explicit transit and preserves all stock and pallet identity', () => {
  const initial = create(), run = stepTo(initial, 'unit.picked'), move = run.plan.moves[0];
  const unit = run.inventory.handlingUnits.find(u => u.id === move.handlingUnitId);
  assert.equal(unit.locationId, null); assert.equal(unit.transit.taskId, move.requestId);
  assert.equal(occupiedLocations(run.inventory).has(move.fromId), false); assert.equal(occupiedLocations(run.inventory).has(move.toId), false);
  assert.deepEqual(run.inventory.stock, data.stock); assert.equal(run.inventory.handlingUnits.length, data.handlingUnits.length);
  assert.equal(initial.inventory.handlingUnits.find(u => u.id === unit.id).locationId, move.fromId);
  assert.deepEqual(validateInventory(run.inventory, LOCATIONS, LAYOUT_ID), run.inventory);
  assert.throws(() => parseInventory(run.inventory), /在途库存/);
  assert.throws(() => planMoves(run.inventory, LOCATIONS, requests, model), /在途任务/);
});
test('deposit occupies only target, clears transit and adds one traceable ledger move', () => {
  const picked = stepTo(create(), 'unit.picked'), run = stepTo(picked, 'unit.placed'), move = run.plan.moves[0];
  const unit = run.inventory.handlingUnits.find(u => u.id === move.handlingUnitId);
  assert.equal(unit.locationId, move.toId); assert.equal(unit.transit, undefined);
  assert.deepEqual(run.inventory.stock, data.stock); assert.equal(run.inventory.changes.length, data.changes.length + 1);
  assert.equal(run.inventory.changes.at(-1).before, move.fromId); assert.equal(run.inventory.changes.at(-1).after, move.toId);
});
test('large and fine timesteps produce identical event sequence, inventory and completion time', () => {
  const one = advanceExecution(create(), 1e6, LOCATIONS); let small = create();
  while (small.status === 'running') small = advanceExecution(small, .37, LOCATIONS);
  assert.equal(one.status, 'completed'); assert.equal(one.elapsedSeconds, one.plan.seconds);
  assert.equal(one.reservations.length, 0); assert.equal(one.resourceTaskId, null);
  assert.deepEqual(one.events, small.events); assert.deepEqual(one.inventory, small.inventory);
  assert.equal(one.events.filter(e => e.kind === 'unit.picked').length, 4); assert.equal(one.events.filter(e => e.kind === 'unit.placed').length, 4);
  assert.equal(advanceExecution(one, 100, LOCATIONS), one);
});
test('pause freezes time, inventory, vehicle and carried load; resume remains deterministic', () => {
  let run = stepTo(create(), 'loaded.departed'); run = advanceExecution(run, 1, LOCATIONS);
  const paused = pauseExecution(run), pose = executionPose(paused, LOCATIONS, model);
  assert.equal(advanceExecution(paused, 1000, LOCATIONS), paused);
  assert.deepEqual(executionPose(paused, LOCATIONS, model), pose);
  assert.ok(pose.load); assert.equal(pose.handlingUnitId, run.plan.moves[0].handlingUnitId);
  assert.equal(advanceExecution(resumeExecution(paused), 1e6, LOCATIONS).status, 'completed');
});
test('destination failure after pickup retains cargo and reservations, then can retry safely', () => {
  let run = stepTo(create(), 'loaded.departed'); const target = run.plan.moves[0].toId;
  const zeroCapacity = LOCATIONS.map(l => l.id === target ? { ...l, capacity: 0 } : l);
  assert.match(advanceExecution(run, 1e6, zeroCapacity).reason, /容量已变化/);
  const disabled = LOCATIONS.map(l => l.id === target ? { ...l, disabled: true } : l);
  run = advanceExecution(run, 1e6, disabled);
  assert.equal(run.status, 'blocked'); assert.match(run.reason, /目标货位已禁用/);
  assert.equal(run.inventory.handlingUnits.filter(u => u.transit).length, 1);
  assert.ok(run.reservations.some(r => r.locationId === target));
  const recovered = restoreExecution(executionCheckpoint(run), run.inventory, LOCATIONS, model);
  assert.equal(recovered.status, 'paused'); assert.ok(recovered.events.some(e => e.kind === 'run.blocked'));
  const retried = advanceExecution(resumeExecution(run), 1e6, LOCATIONS);
  assert.equal(retried.status, 'completed'); assert.equal(retried.events.filter(e => e.kind === 'unit.picked').length, 4);
});
test('checkpoints recover in-transit state paused and reject mismatched inventory/cursor', () => {
  const picked = advanceExecution(stepTo(create(), 'loaded.departed'), 2.3, LOCATIONS);
  const checkpoint = JSON.parse(JSON.stringify(executionCheckpoint(picked))), current = JSON.parse(JSON.stringify(picked.inventory));
  const restored = restoreExecution(checkpoint, current, LOCATIONS, model);
  assert.equal(restored.status, 'paused'); assert.equal(restored.elapsedSeconds, picked.elapsedSeconds);
  assert.deepEqual(restored.inventory, current); assert.deepEqual(restored.reservations, picked.reservations);
  assert.deepEqual(executionPose(restored, LOCATIONS, model), executionPose(picked, LOCATIONS, model));
  const changed = structuredClone(current); changed.stock[0].quantity++;
  assert.throws(() => restoreExecution(checkpoint, changed, LOCATIONS, model), /库存已经变化|不一致/);
  assert.throws(() => restoreExecution({ ...checkpoint, cursor: 1e8 }, current, LOCATIONS, model), /游标/);
  const tampered = structuredClone(checkpoint); tampered.events.find(e => e.kind === 'unit.picked').handlingUnitId = 'wrong';
  assert.throws(() => restoreExecution(tampered, current, LOCATIONS, model), /对象不匹配/);
});
test('blocking before the next task keeps the vehicle at the last completed destination', () => {
  const run = create(), disabledId = run.plan.moves[1].fromId;
  const disabled = LOCATIONS.map(l => l.id === disabledId ? { ...l, disabled: true } : l);
  const blocked = advanceExecution(run, 1e6, disabled), point = run.plan.moves[0].loadedRoute.points.at(-1);
  assert.equal(blocked.status, 'blocked'); assert.equal(blocked.tasks[0].status, 'completed'); assert.equal(blocked.tasks[1].status, 'reserved');
  const pose = executionPose(blocked, LOCATIONS, model); assert.equal(pose.x, point[0]); assert.equal(pose.z, point[1]);
});
test('rollback during carrying restores the entire initial snapshot and preserves execution audit', () => {
  const run = stepTo(create(), 'unit.picked'), rolled = rollbackExecution(run);
  assert.equal(rolled.status, 'rolledBack'); assert.deepEqual(rolled.inventory, data); assert.equal(rolled.reservations.length, 0);
  assert.equal(rolled.inventory.handlingUnits.some(u => u.transit), false); assert.equal(rolled.events.at(-1).kind, 'run.rolledBack');
  assert.equal(inventoryFingerprint(run.initialInventory), inventoryFingerprint(data));
  const restored = restoreExecution(executionCheckpoint(rolled), rolled.inventory, LOCATIONS, model);
  assert.equal(restored.status, 'rolledBack');
});
test('route playback honors travel speeds and explicit turn dwell', () => {
  const path = { points: [[0, 0], [2, 0], [2, 3]], metres: 5, turns: 1 };
  assert.deepEqual(routePose(path, 1, 1, 4), { x: 1, z: 0, yaw: -0 });
  assert.equal(routePose(path, 4, 1, 4).x, 2); assert.equal(routePose(path, 4, 1, 4).z, 0);
  assert.ok(Math.abs(routePose(path, 4, 1, 4).yaw + Math.PI / 4) < 1e-8);
  assert.equal(routePose(path, 7, 1, 4).z, 1); assert.equal(routePose(path, 100, 1, 4).z, 3);
});
test('carried pallet position is continuous at loaded departure and destination arrival', () => {
  const initial = create();
  for (const seconds of [initial.plan.moves[0].pickupSeconds, initial.steps.find(s => s.kind === 'destination.arrived').seconds]) {
    const before = executionPose(advanceExecution(initial, seconds - 1e-6, LOCATIONS), LOCATIONS, model).load;
    const after = executionPose(advanceExecution(initial, seconds + 1e-6, LOCATIONS), LOCATIONS, model).load;
    assert.ok(before && after); assert.ok(Math.hypot(before.x - after.x, before.y - after.y, before.z - after.z) < 1e-4);
  }
});
test('real 3D pallet instances follow engine pose and are not duplicated at the released source', () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, fillText() {} }) }) };
  const campus = createCampus(true);
  try {
    const run = advanceExecution(stepTo(create(), 'loaded.departed'), 2, LOCATIONS), pose = executionPose(run, LOCATIONS, model);
    campus.syncInventory(run.inventory); campus.presentExecution(pose, run.inventory); campus.root.updateMatrixWorld(true);
    assert.equal(campus.unitHandles.size, data.handlingUnits.length);
    const handle = campus.unitHandles.get(pose.handlingUnitId)[0], matrix = new THREE.Matrix4(); handle.mesh.getMatrixAt(handle.index, matrix);
    const point = new THREE.Vector3().setFromMatrixPosition(matrix);
    assert.ok(Math.abs(point.x - pose.load.x) < 1e-5); assert.ok(Math.abs(point.y - pose.load.y) < 1e-5); assert.ok(Math.abs(point.z - pose.load.z) < 1e-5);
    assert.equal(campus.root.getObjectByName('reach-truck-system').visible, true);
  } finally { campus.dispose(); if (previous) globalThis.document = previous; else delete globalThis.document; }
});

test('pallet, cartons and tape rotate rigidly with the forks through a loaded turn', () => {
  const initial = create(), move = initial.plan.moves.find(m => m.loadedRoute.points.length > 2);
  assert.ok(move);
  const path = move.loadedRoute.points;
  const turnStart = move.pickupSeconds + Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1]) / model.loadedSpeed;
  const runA = advanceExecution(initial, turnStart + model.turnSeconds * .25, LOCATIONS);
  const runB = advanceExecution(initial, turnStart + model.turnSeconds * .75, LOCATIONS);
  const a = executionPose(runA, LOCATIONS, model), b = executionPose(runB, LOCATIONS, model);
  assert.ok(a.load && b.load); assert.ok(Math.abs(b.yaw - a.yaw) > .1);
  assert.ok(Math.abs((b.load.yaw - a.load.yaw) - (b.yaw - a.yaw)) < 1e-8);
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, fillText() {} }) }) };
  const campus = createCampus(true);
  try {
    campus.syncInventory(runB.inventory);
    const source = LOCATIONS.find(l => l.id === move.fromId);
    for (const pose of [a, b, a]) {
      campus.presentExecution(pose, runB.inventory);
      const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pose.load.yaw);
      for (const handle of campus.unitHandles.get(move.handlingUnitId)) {
        const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
        handle.mesh.getMatrixAt(handle.index, matrix); matrix.decompose(position, quaternion, scale);
        const expected = new THREE.Vector3(...handle.position).sub(new THREE.Vector3(source.position.x, source.position.y, source.position.z))
          .applyQuaternion(rotation).add(new THREE.Vector3(pose.load.x, pose.load.y, pose.load.z));
        assert.ok(position.distanceTo(expected) < 1e-5);
        const local = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(handle.rotation ?? [0, 0, 0])));
        assert.ok(quaternion.angleTo(rotation.clone().multiply(local)) < 1e-3);
      }
    }
  } finally { campus.dispose(); if (previous) globalThis.document = previous; else delete globalThis.document; }
});
