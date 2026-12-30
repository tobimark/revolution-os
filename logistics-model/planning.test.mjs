import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateInventory, seededRandom } from '../shared/twin/generator.ts';
import { minimumAssignment, minimumOrder, createWorkload, planMoves } from '../shared/twin/optimization.ts';
import { moveHandlingUnit, validateInventory } from '../shared/twin/inventory.ts';
import { LOCATIONS, RACK_LOCATIONS, LAYOUT_ID } from '../src/logistics-model/location-layout.ts';
import { STAGING, STAGING_AREAS, STAGING_LOCATIONS, doorX } from '../src/logistics-model/staging-layout.ts';
import { BUILDING } from '../src/logistics-model/building-scale.ts';
import { RACK_FRONT_END } from '../src/logistics-model/rack-layout.ts';
import { createPlanningModel } from '../src/logistics-model/warehouse-routing.ts';
import { occupiedLocations, stagingBlockers } from '../shared/twin/staging-access.ts';
import { parseInventory, sampleInventory } from '../src/logistics-model/inventory-data.ts';

const recipe = { version: 1, seed: 'test-123', warehouseIds: ['02'], asOf: '2026-10-27T09:00:00+08:00', occupancyPercent: 35, stagingPercent: 50, skuCount: 8, distribution: 'uniform', quarantinePercent: 0 };
const generate = (changes = {}) => generateInventory({ ...recipe, ...changes }, LOCATIONS, LAYOUT_ID);
const permutations = values => values.length ? values.flatMap((value, i) => permutations(values.filter((_, j) => j !== i)).map(tail => [value, ...tail])) : [[]];
const model = createPlanningModel('02');

test('27 doors each have one dense 12-cell staging area, clear transverse aisle and dock apron', () => {
  assert.equal(STAGING_AREAS.length, 27); assert.equal(STAGING_LOCATIONS.length, 324);
  assert.equal(LOCATIONS.length, 8964); assert.equal(RACK_LOCATIONS.length, 8640);
  assert.equal(new Set(STAGING_AREAS.map(a => a.doorId)).size, 27);
  for (const area of STAGING_AREAS) {
    assert.equal(area.position.x, doorX(area.doorNumber)); assert.equal(area.capacity, area.locationIds.length);
    assert.ok(Math.abs(area.position.x) + area.size.width / 2 < BUILDING.width / 2);
    assert.ok(area.position.z + area.size.depth / 2 < BUILDING.depth / 2);
    assert.ok(area.position.z - area.size.depth / 2 > STAGING.crossAisleZ + 1.75);
    assert.ok(STAGING.crossAisleZ > RACK_FRONT_END + 2);
    assert.ok(area.position.z - area.size.depth / 2 - (RACK_FRONT_END + .25) >= 3.5);
    assert.ok(BUILDING.depth / 2 - (area.position.z + area.size.depth / 2) >= 4.5);
    const cells = STAGING_LOCATIONS.filter(l => l.areaId === area.id);
    assert.equal(cells.length, 12); assert.equal(cells[0].position.z, cells[1].position.z);
    assert.ok(cells[1].position.x - cells[0].position.x > 1.2);
    for (const cell of cells) {
      assert.ok(Math.abs(cell.position.x - area.position.x) + cell.size.depth / 2 < area.size.width / 2);
      assert.ok(Math.abs(cell.position.z - area.position.z) + cell.size.width / 2 < area.size.depth / 2);
      for (const other of cells) if (cell !== other) assert.ok(Math.abs(cell.position.x - other.position.x) >= 1.2 || Math.abs(cell.position.z - other.position.z) >= 1);
    }
  }
});
test('two-cell v2 snapshots migrate to distinct front cells without losing IDs or stock', () => {
  const data = sampleInventory(); data.layoutId = 'logistics-racks-staging-v2';
  data.handlingUnits[0].locationId = 'LOC-STAGE-02-05-P1';
  data.handlingUnits[1].locationId = 'LOC-STAGE-02-05-P2';
  const next = parseInventory(data);
  assert.equal(next.handlingUnits[0].locationId, 'LOC-STAGE-02-05-C1-D1');
  assert.equal(next.handlingUnits[1].locationId, 'LOC-STAGE-02-05-C3-D1');
  assert.deepEqual(next.stock, data.stock);
});
test('v1 migration keeps all inventory identities and accepts staging moves without changing stock', () => {
  const old = JSON.parse(readFileSync(new URL('./data/inventory.sample.json', import.meta.url)));
  const data = parseInventory(old); assert.equal(data.layoutId, LAYOUT_ID); assert.deepEqual(data.handlingUnits, old.handlingUnits);
  const target = STAGING_LOCATIONS.find(l => l.warehouseId === '02');
  const moved = moveHandlingUnit(data, 'HU-0001', target.id, LOCATIONS);
  assert.deepEqual(moved.stock, data.stock); assert.equal(moved.handlingUnits[0].locationId, target.id);
  assert.throws(() => moveHandlingUnit(moved, 'HU-0002', target.id, LOCATIONS), /重复占位/);
});
test('generation is deterministic, scoped, referentially valid and round-trips with recipe', () => {
  const first = generate(); assert.deepEqual(first, generate()); assert.notDeepEqual(first, generate({ seed: 'other' }));
  assert.equal(first.handlingUnits.length, Math.round(2880 * .35) + 54);
  assert.equal(new Set(first.handlingUnits.map(u => u.locationId)).size, first.handlingUnits.length);
  assert.ok(first.handlingUnits.every(u => LOCATIONS.find(l => l.id === u.locationId).warehouseId === '02'));
  assert.deepEqual(parseInventory(JSON.parse(JSON.stringify(first))), first);
  assert.equal(recipe.occupancyPercent, 35);
});
test('generator supports empty and full warehouse states, quarantine and spatial bias', () => {
  assert.equal(generate({ occupancyPercent: 0, stagingPercent: 0 }).handlingUnits.length, 0);
  const full = generate({ warehouseIds: ['01', '02', '03'], occupancyPercent: 100, stagingPercent: 100, quarantinePercent: 100 });
  assert.equal(full.handlingUnits.length, LOCATIONS.length); assert.ok(full.stock.every(s => s.status === 'quarantine'));
  assert.deepEqual(validateInventory(full, LOCATIONS, LAYOUT_ID), full);
  const meanZ = data => data.handlingUnits.map(u => LOCATIONS.find(l => l.id === u.locationId)).filter(l => l.kind === 'rack').reduce((s, l, _, ls) => s + l.position.z / ls.length, 0);
  assert.ok(meanZ(generate({ distribution: 'near-doors' })) > meanZ(generate({ distribution: 'rear-heavy' })) + 30);
  for (const bad of [{ occupancyPercent: 101 }, { stagingPercent: -1 }, { skuCount: 1.5 }, { warehouseIds: ['wrong'] }, { seed: '' }, { asOf: 'invalid' }]) assert.throws(() => generate(bad));
});
test('minimum assignment matches exhaustive search for rectangular random matrices', () => {
  const rng = seededRandom('assignment');
  for (let trial = 0; trial < 30; trial++) {
    const costs = Array.from({ length: 3 }, () => Array.from({ length: 5 }, () => Math.floor(rng() * 100)));
    const actual = minimumAssignment(costs).reduce((sum, j, i) => sum + costs[i][j], 0);
    const expected = Math.min(...permutations([0, 1, 2, 3, 4]).map(p => costs.reduce((sum, row, i) => sum + row[p[i]], 0)));
    assert.equal(actual, expected);
  }
  assert.deepEqual(minimumAssignment([[1, 2], [1, 1e15]]), [1, 0]);
  assert.throws(() => minimumAssignment([[1, 1e15], [1, 1e15]]));
});
test('fixed-destination ordering matches exhaustive permutations including asymmetric costs', () => {
  const rng = seededRandom('order');
  for (let trial = 0; trial < 8; trial++) {
    const initial = Array.from({ length: 6 }, () => rng() * 100), matrix = initial.map(() => initial.map(() => rng() * 100));
    const score = p => initial[p[0]] + p.slice(1).reduce((sum, next, i) => sum + matrix[p[i]][next], 0);
    const expected = Math.min(...permutations([0, 1, 2, 3, 4, 5]).map(score));
    assert.ok(Math.abs(score(minimumOrder(initial, matrix)) - expected) < 1e-8);
  }
});
test('ordering honors lane precedence and rejects cyclic prerequisites', () => {
  const initial = [1, 9, 2, 4], matrix = initial.map((_, i) => initial.map((x, j) => x + Math.abs(j - i)));
  const prerequisites = [1 << 2, 0, 1 << 1, 0];
  const score = p => initial[p[0]] + p.slice(1).reduce((sum, n, i) => sum + matrix[p[i]][n], 0);
  const feasible = permutations([0, 1, 2, 3]).filter(p => p.indexOf(1) < p.indexOf(2) && p.indexOf(2) < p.indexOf(0));
  assert.equal(score(minimumOrder(initial, matrix, prerequisites)), Math.min(...feasible.map(score)));
  assert.throws(() => minimumOrder([1, 1], [[0, 1], [1, 0]], [2, 1]), /前置约束/);
});
test('dense lanes expose blockers, generate deep-first stock and reject blocked pickup', () => {
  const data = generate({ stagingPercent: 100 });
  const occupied = occupiedLocations(data);
  const deep = STAGING_LOCATIONS.find(l => l.warehouseId === '02' && l.depthIndex === 3);
  assert.equal(stagingBlockers(deep, LOCATIONS, occupied).length, 3);
  const unit = data.handlingUnits.find(u => u.locationId === deep.id);
  assert.throws(() => planMoves(data, LOCATIONS, [{ id: 'blocked', handlingUnitId: unit.id, direction: 'putaway' }], model), /遮挡/);
  const half = generate();
  const stages = half.handlingUnits.map(u => LOCATIONS.find(l => l.id === u.locationId)).filter(l => l.kind === 'staging');
  assert.ok(stages.every(l => l.depthIndex >= 2));
  const requests = createWorkload(half, LOCATIONS, { warehouseId: '02', count: 10, mode: 'putaway', seed: 'lane' });
  for (const request of requests) {
    const source = LOCATIONS.find(l => l.id === half.handlingUnits.find(u => u.id === request.handlingUnitId).locationId);
    assert.equal(source.depthIndex, 2); assert.equal(stagingBlockers(source, LOCATIONS, occupiedLocations(half)).length, 0);
  }
});
test('mixed planning preserves snapshot, produces unique feasible moves and uses the faster candidate', () => {
  const data = generate(), before = structuredClone(data);
  const requests = createWorkload(data, LOCATIONS, { warehouseId: '02', count: 10, mode: 'mixed', seed: 'tasks' });
  const result = planMoves(data, LOCATIONS, requests, model);
  assert.deepEqual(data, before); assert.equal(result.optimized.moves.length, 10); assert.equal(result.proof.joint, 'not-proven');
  assert.deepEqual(result, planMoves(data, LOCATIONS, requests, model));
  assert.ok(result[result.recommended].seconds <= result.baseline.seconds + 1e-8);
  for (const candidate of [result.baseline, result.optimized]) {
    assert.equal(new Set(candidate.moves.map(m => m.toId)).size, requests.length);
    let previous = 0, replay = data;
    for (const move of candidate.moves) {
      assert.equal(move.startSeconds, previous); assert.ok(move.endSeconds > move.pickupSeconds); previous = move.endSeconds;
      for (const id of [move.fromId, move.toId]) assert.equal(stagingBlockers(LOCATIONS.find(l => l.id === id), LOCATIONS, occupiedLocations(replay)).length, 0);
      replay = moveHandlingUnit(replay, move.handlingUnitId, move.toId, LOCATIONS);
    }
    assert.equal(previous, candidate.seconds); assert.equal(replay.handlingUnits.length, data.handlingUnits.length);
    assert.deepEqual(replay.stock, data.stock);
  }
});
test('planner rejects full destinations, invalid tasks, quarantine and insufficient staging for selected door', () => {
  const full = generate({ occupancyPercent: 100 });
  const inbound = createWorkload(full, LOCATIONS, { warehouseId: '02', count: 1, mode: 'putaway', seed: 'tasks' });
  assert.throws(() => planMoves(full, LOCATIONS, inbound, model), /空位不足/);
  const data = generate({ stagingPercent: 50 });
  const tasks = createWorkload(data, LOCATIONS, { warehouseId: '02', count: 7, mode: 'retrieve', seed: 'tasks', destinationAreaId: 'STAGE-02-01' });
  assert.throws(() => planMoves(data, LOCATIONS, tasks, model), /分配/);
  assert.throws(() => planMoves(data, LOCATIONS, [tasks[0], tasks[0]], model), /重复/);
  const blocked = structuredClone(data); blocked.stock.find(s => s.handlingUnitId === tasks[0].handlingUnitId).status = 'quarantine';
  assert.throws(() => planMoves(blocked, LOCATIONS, [tasks[0]], model), /冻结/);
  assert.throws(() => createWorkload(generate({ quarantinePercent: 100 }), LOCATIONS, { warehouseId: '02', count: 1, mode: 'retrieve', seed: 'tasks' }), /只有 0/);
  assert.throws(() => createWorkload(data, LOCATIONS, { warehouseId: '02', count: 11, mode: 'retrieve', seed: 'tasks' }));
});
test('routes are orthogonal, stay inside warehouse and charge actual polyline length', () => {
  const stage = STAGING_LOCATIONS.find(l => l.warehouseId === '02');
  for (const source of RACK_LOCATIONS.filter(l => l.warehouseId === '02' && l.level === 0)) {
    const route = model.route(source, stage);
    let length = 0;
    for (let i = 1; i < route.points.length; i++) {
      const [x, z] = route.points[i], [px, pz] = route.points[i - 1];
      assert.ok(Math.abs(x - px) < 1e-8 || Math.abs(z - pz) < 1e-8);
      assert.ok(Math.abs(x) < BUILDING.width / 2 && Math.abs(z) < BUILDING.depth / 2);
      length += Math.hypot(x - px, z - pz);
    }
    assert.ok(Math.abs(length - route.metres) < 1e-8);
    assert.ok(route.points.some(p => p[1] === STAGING.crossAisleZ));
  }
});
