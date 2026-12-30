import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateInventory } from '../shared/twin/generator.ts';
import { createWorkload, planMoves } from '../shared/twin/optimization.ts';
import { createExecution, advanceTimedExecution, executionCheckpoint, restoreExecution, pauseExecution, resumeExecution, rollbackExecution } from '../shared/twin/execution.ts';
import { businessLocations, createBusinessFlow, equipmentAvailable, injectBusinessEvents, parseBusinessFlow, parseBusinessScenario, pendingBusinessRequests } from '../shared/twin/business-flow.ts';
import { LOCATIONS, LAYOUT_ID } from '../src/logistics-model/location-layout.ts';
import { createPlanningModel } from '../src/logistics-model/warehouse-routing.ts';

const started = '2026-10-30T00:00:00Z', model = createPlanningModel('02');
const data = generateInventory({ version: 1, seed: 'timed-input', warehouseIds: ['02'], asOf: started, occupancyPercent: 5, stagingPercent: 25, skuCount: 3, distribution: 'uniform', quarantinePercent: 0 }, LOCATIONS, LAYOUT_ID);
const requests = createWorkload(data, LOCATIONS, { warehouseId: '02', count: 2, mode: 'mixed', seed: 'timed' });
const release = (i, seconds, priority = 0) => ({ id: `E-${i}`, seconds, source: 'orders', sequence: i, kind: 'task.release', request: { ...requests[i], releaseSeconds: seconds, priority } });
const event = (kind, seconds, extra, seq = 1) => ({ id: `${kind}-${seq}`, kind, seconds, source: 'controls', sequence: seq, ...extra });
const scenario = events => ({ version: 1, id: 'TEST-FLOW', warehouseId: '02', events });
const make = extra => {
  const flow = createBusinessFlow(scenario([release(0, 0), release(1, 30, 10), ...extra]), LOCATIONS);
  const cmp = planMoves(data, LOCATIONS, pendingBusinessRequests(flow), model);
  const run = createExecution(data, cmp, cmp.recommended, LOCATIONS, model, started, 'RUN-timed');
  return { ...run, businessFlow: flow, initialBusinessFlow: flow };
};

test('events normalize, redelivery is idempotent, conflicting IDs/sequences and duplicate releases are atomic errors', () => {
  const e = release(0, 0), s = parseBusinessScenario(scenario([e, { ...e }, release(1, 30)]), LOCATIONS);
  assert.equal(s.events.length, 2);
  assert.throws(() => parseBusinessScenario(scenario([e, { ...e, seconds: 2, request: { ...e.request, releaseSeconds: 2 } }]), LOCATIONS), /冲突/);
  assert.throws(() => parseBusinessScenario(scenario([e, { ...release(1, 30), sequence: 0 }]), LOCATIONS), /序号/);
  assert.throws(() => parseBusinessScenario(scenario([e, { ...e, id: 'other', sequence: 2 }]), LOCATIONS), /重复释放/);
  assert.throws(() => createBusinessFlow(scenario([{ ...e, seconds: -1 }]), LOCATIONS), /时间/);
  assert.throws(() => createBusinessFlow(scenario([{ ...e, request: { ...e.request, dueSeconds: -1 } }]), LOCATIONS), /交期/);
  assert.throws(() => createBusinessFlow(scenario([event('equipment.disable', 2, { resourceId: 'wrong' })]), LOCATIONS), /设备/);
});

test('same-time ordering is explicit and independent of array order; task priority selects released work only', () => {
  const a = event('equipment.disable', 30, { resourceId: 'FORKLIFT-02-01' }, 1);
  const b = event('equipment.enable', 30, { resourceId: 'FORKLIFT-02-01' }, 2);
  const first = createBusinessFlow(scenario([b, release(1, 30, 10), a, release(0, 0)]), LOCATIONS);
  const second = createBusinessFlow(scenario([release(0, 0), a, b, release(1, 30, 10)]), LOCATIONS);
  assert.deepEqual(first, second);
  assert.deepEqual(pendingBusinessRequests(first).map(r => r.id), [requests[0].id]);
  const later = { ...first, seconds: 30 };
  assert.equal(equipmentAvailable(later), true);
  assert.deepEqual(pendingBusinessRequests(later).map(r => r.id), [requests[1].id, requests[0].id]);
});

test('manual injection accepts exact redelivery but rejects retroactive and malformed events', () => {
  const f = createBusinessFlow(scenario([release(0, 0)]), LOCATIONS);
  assert.deepEqual(injectBusinessEvents(f, [release(0, 0)], LOCATIONS), f);
  const next = injectBusinessEvents(f, [release(1, 30)], LOCATIONS);
  assert.equal(next.scenario.events.length, 2); assert.equal(f.scenario.events.length, 1);
  assert.throws(() => injectBusinessEvents(f, [release(1, 0)], LOCATIONS), /晚于/);
  assert.throws(() => parseBusinessFlow({ ...f, completedRequestIds: ['unknown'] }, LOCATIONS), /已完成/);
});

test('new task releases during carrying; equipment stop preserves exact cargo/vehicle clock, restore resumes deterministically', () => {
  const base = make([]), pickup = base.plan.moves[0].pickupSeconds;
  const stop = pickup + 1, restore = stop + 20;
  const run = make([
    event('equipment.disable', stop, { resourceId: base.resourceId }, 1),
    event('equipment.enable', restore, { resourceId: base.resourceId }, 2),
  ]);
  const blocked = advanceTimedExecution(run, stop + 5, LOCATIONS);
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.elapsedSeconds, stop);
  assert.equal(blocked.inventory.handlingUnits.filter(u => u.transit).length, 1);
  assert.equal(pendingBusinessRequests(blocked.businessFlow).length, 2);
  const unchanged = advanceTimedExecution(blocked, 3, LOCATIONS);
  assert.equal(unchanged.elapsedSeconds, stop); assert.deepEqual(unchanged.inventory, blocked.inventory);
  assert.equal(advanceTimedExecution(pauseExecution(run), 10, LOCATIONS).businessFlow.seconds, 0);
  const cp = executionCheckpoint(blocked);
  const recovered = restoreExecution(cp, blocked.inventory, LOCATIONS, model);
  assert.equal(recovered.status, 'paused'); assert.deepEqual(recovered.businessFlow, blocked.businessFlow);
  const finished = advanceTimedExecution(resumeExecution(recovered), 10000, LOCATIONS);
  const one = advanceTimedExecution(run, 10000, LOCATIONS);
  assert.equal(finished.status, 'completed'); assert.deepEqual(finished.inventory, one.inventory);
  assert.deepEqual(finished.businessFlow, one.businessFlow);
  assert.deepEqual(one.inventory.stock, data.stock);
  let small = run;
  while (small.status !== 'completed') small = advanceTimedExecution(small, .37, LOCATIONS);
  assert.deepEqual(small.inventory, one.inventory); assert.deepEqual(small.events, one.events);
  assert.ok(Math.abs(small.businessFlow.seconds - one.businessFlow.seconds) < 1e-6);
});

test('target disable at exact place boundary wins, keeps in-transit identity, and restoration retries without duplication', () => {
  const base = make([]), toId = base.plan.moves[0].toId;
  const placing = base.steps.find(s => s.kind === 'unit.placed').seconds;
  const run = make([
    event('location.disable', placing, { locationId: toId }, 1),
    event('location.enable', placing + 20, { locationId: toId }, 2),
  ]);
  const blocked = advanceTimedExecution(run, placing + 5, LOCATIONS);
  assert.equal(blocked.status, 'blocked'); assert.match(blocked.reason, /禁用/);
  assert.equal(blocked.inventory.handlingUnits.find(u => u.id === run.plan.moves[0].handlingUnitId).locationId, null);
  assert.equal(businessLocations(blocked.businessFlow, LOCATIONS).find(l => l.id === toId).disabled, true);
  const restored = restoreExecution(executionCheckpoint(blocked), blocked.inventory, LOCATIONS, model);
  const done = advanceTimedExecution(resumeExecution(restored), 10000, LOCATIONS);
  assert.equal(done.status, 'completed'); assert.equal(done.events.filter(e => e.kind === 'unit.placed').length, 1);
  const rolled = rollbackExecution(blocked);
  assert.deepEqual(rolled.inventory, data); assert.equal(rolled.businessFlow.seconds, 0);
  assert.deepEqual(restoreExecution(executionCheckpoint(rolled), rolled.inventory, LOCATIONS, model).inventory, data);
});

test('admission excludes disabled targets and gives concrete failures for frozen/missing stock', () => {
  const base = make([]), toId = base.plan.moves[0].toId;
  const f = createBusinessFlow(scenario([release(0, 0), event('location.disable', 0, { locationId: toId })]), LOCATIONS);
  const cmp = planMoves(data, businessLocations(f, LOCATIONS), pendingBusinessRequests(f), model);
  assert.notEqual(cmp.optimized.moves[0].toId, toId);
  const frozen = { ...data, stock: data.stock.map(s => s.handlingUnitId === requests[0].handlingUnitId ? { ...s, status: 'quarantine' } : s) };
  assert.throws(() => planMoves(frozen, LOCATIONS, pendingBusinessRequests(f), model), /冻结/);
  const run = createExecution(data, cmp, cmp.recommended, businessLocations(f, LOCATIONS), model, started, 'RUN-disabled-admission');
  const timed = { ...run, businessFlow: f, initialBusinessFlow: f };
  const paused = pauseExecution(advanceTimedExecution(timed, 2, LOCATIONS));
  assert.deepEqual(restoreExecution(executionCheckpoint(paused), paused.inventory, LOCATIONS, model).plan, paused.plan);
});

test('restoration rejects altered business clocks, historical events and forged completion flags', () => {
  const run = advanceTimedExecution(make([]), 10, LOCATIONS);
  const cp = executionCheckpoint(run);
  const changedTime = structuredClone(cp); changedTime.businessFlow.seconds = 0;
  assert.throws(() => restoreExecution(changedTime, run.inventory, LOCATIONS, model), /业务时钟/);
  const changedHistory = JSON.parse(JSON.stringify(cp)); changedHistory.businessFlow.scenario.events[0].request.priority++;
  assert.throws(() => restoreExecution(changedHistory, run.inventory, LOCATIONS, model), /初始业务事件/);
  const changedDone = structuredClone(cp); changedDone.businessFlow.completedRequestIds = [requests[0].id];
  assert.throws(() => restoreExecution(changedDone, run.inventory, LOCATIONS, model), /完成状态/);
});
