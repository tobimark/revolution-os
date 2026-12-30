import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoScenario } from '../src/features/digital-twin/demo/scenario.ts';
import { LOCATIONS } from '../src/logistics-model/location-layout.ts';
import { createPlanningModel } from '../src/logistics-model/warehouse-routing.ts';
import { equipmentAvailable, pendingBusinessRequests } from '../shared/twin/business-flow.ts';
import { advanceTimedExecution, createExecution, executionPose } from '../shared/twin/execution.ts';

const scenario = createDemoScenario();
const { inventory, comparison, flow, stopSeconds, resumeSeconds } = scenario;
const model = createPlanningModel(comparison.model.warehouseId);
function start(variant) {
  const run = createExecution(inventory, comparison, variant, LOCATIONS, model, inventory.source.updatedAt);
  return { ...run, businessFlow: flow, initialBusinessFlow: flow };
}

test('demo builds independent snapshots with identical orders, routes and comparison results', () => {
  const replay = createDemoScenario();
  assert.notEqual(replay.inventory, inventory);
  assert.notEqual(replay.flow, flow);
  assert.deepEqual(replay, scenario);
  assert.deepEqual(pendingBusinessRequests(flow), comparison.requests);
  assert.equal(comparison.requests.filter(r => r.direction === 'putaway').length, 3);
  assert.equal(comparison.requests.filter(r => r.direction === 'retrieve').length, 3);
  assert.equal(comparison.recommended, 'optimized');
  assert.ok(comparison.optimized.seconds < comparison.baseline.seconds);
  assert.ok(comparison.optimized.emptyMetres < comparison.baseline.emptyMetres);
});

test('demo holds the first load through the outage, then resumes without duplicating any move', () => {
  const run = start(comparison.recommended);
  const stopped = advanceTimedExecution(run, stopSeconds, LOCATIONS);
  assert.equal(stopped.status, 'blocked');
  assert.equal(equipmentAvailable(stopped.businessFlow), false);
  const pose = executionPose(stopped, LOCATIONS, model);
  assert.equal(pose.phase, '载货行驶');
  assert.equal(pose.handlingUnitId, run.plan.moves[0].handlingUnitId);
  assert.ok(pose.load);
  const resumed = advanceTimedExecution(stopped, resumeSeconds - stopSeconds, LOCATIONS);
  assert.equal(resumed.status, 'running');
  assert.equal(equipmentAvailable(resumed.businessFlow), true);
  assert.equal(resumed.elapsedSeconds, stopSeconds);
  assert.deepEqual(executionPose(resumed, LOCATIONS, model), pose);

  const done = advanceTimedExecution(resumed, run.plan.seconds, LOCATIONS);
  assert.equal(done.status, 'completed');
  assert.equal(done.events.filter(e => e.kind === 'run.blocked').length, 1);
  assert.equal(done.events.filter(e => e.kind === 'unit.placed').length, comparison.requests.length);
  assert.deepEqual(pendingBusinessRequests(done.businessFlow), []);
  assert.deepEqual(done.inventory.stock, inventory.stock);
  assert.equal(done.inventory.handlingUnits.some(u => u.transit), false);
  assert.ok(Math.abs(done.businessFlow.seconds - run.plan.seconds - (resumeSeconds - stopSeconds)) < 1e-6);

  const baseline = advanceTimedExecution(start('baseline'), comparison.baseline.seconds + resumeSeconds, LOCATIONS);
  assert.equal(baseline.status, 'completed');
  const timeSaved = baseline.businessFlow.seconds - done.businessFlow.seconds;
  assert.ok(Math.abs(timeSaved - (comparison.baseline.seconds - run.plan.seconds)) < 1e-6);
});
