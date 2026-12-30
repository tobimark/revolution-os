import { validateInventory } from './inventory';
import type { HandlingUnit, InventoryData, Location } from './inventory';
import { seededRandom, shuffled } from './generator';
import { occupiedLocations, sameLane, stagingBlockers } from './staging-access';

export type Point2 = [number, number];
export interface TravelRoute { points: Point2[]; metres: number; turns: number }
export interface PlanningModel {
  version: string; warehouseId: string; start: Point2;
  emptySpeed: number; loadedSpeed: number; turnSeconds: number;
  route: (from: Location | null, to: Location) => TravelRoute;
  handlingSeconds: (location: Location) => number;
}
export interface WorkRequest { id: string; handlingUnitId: string; direction: 'putaway' | 'retrieve'; allowedAreaIds?: string[]; releaseSeconds?: number; priority?: number; dueSeconds?: number }
export interface PlannedMove {
  requestId: string; handlingUnitId: string; direction: WorkRequest['direction']; fromId: string; toId: string;
  startSeconds: number; pickupSeconds: number; endSeconds: number;
  emptyRoute: TravelRoute; loadedRoute: TravelRoute; handlingSeconds: number;
  prerequisiteRequestIds: string[];
}
export interface CandidatePlan {
  moves: PlannedMove[]; seconds: number; loadedMetres: number; emptyMetres: number; palletsPerHour: number;
}
export interface PlanningComparison {
  basis: { fingerprint: string; layoutId: string; source: InventoryData['source'] };
  requests: WorkRequest[];
  model: { version: string; warehouseId: string; start: Point2; emptySpeed: number; loadedSpeed: number; turnSeconds: number };
  baseline: CandidatePlan | null; baselineFailure?: string; optimized: CandidatePlan;
  recommended: 'baseline' | 'optimized'; assignmentMinimumSeconds: number;
  proof: { assignment: 'optimal'; orderGivenAssignment: 'optimal'; joint: 'not-proven' };
}
export const MAX_PLANNING_BATCH = 10;
const INF = 1e15;
function fail(message: string): never { throw new Error(message); }
export function inventoryFingerprint(data: InventoryData): string {
  let hash = 2166136261;
  for (const char of JSON.stringify(data)) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Rectangular minimum-cost injective assignment via primal-dual augmentations. */
export function minimumAssignment(costs: number[][]): number[] {
  const n = costs.length, m = costs[0]?.length ?? 0;
  if (!n) return [];
  if (m < n || costs.some(row => row.length !== m || row.some(value => !Number.isFinite(value) || value < 0))) fail('没有足够的可分配目的位');
  const u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), owner = Array(m + 1).fill(0), previous = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    owner[0] = i; let column = 0;
    const slack = Array(m + 1).fill(INF), used = Array(m + 1).fill(false);
    do {
      used[column] = true; const row = owner[column]; let delta = INF, next = 0;
      for (let j = 1; j <= m; j++) if (!used[j]) {
        const cost = costs[row - 1][j - 1] - u[row] - v[j];
        if (cost < slack[j]) { slack[j] = cost; previous[j] = column; }
        if (slack[j] < delta) { delta = slack[j]; next = j; }
      }
      if (delta >= INF / 2) fail('尺寸、方向或暂存区约束下没有可行的货位分配');
      for (let j = 0; j <= m; j++) { if (used[j]) { u[owner[j]] += delta; v[j] -= delta; } else slack[j] -= delta; }
      column = next;
    } while (owner[column] !== 0);
    do { const next = previous[column]; owner[column] = owner[next]; column = next; } while (column !== 0);
  }
  const result = Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (owner[j]) result[owner[j] - 1] = j - 1;
  if (result.some((column, row) => column < 0 || costs[row][column] >= INF / 2)) fail('没有满足全部约束的货位分配');
  return result;
}

/** Held–Karp DP: exact order for fixed pickup/drop assignments, with no return leg. */
export function minimumOrder(initial: number[], transitions: number[][], prerequisites: number[] = initial.map(() => 0)): number[] {
  const n = initial.length;
  if (!n) return [];
  if (n > MAX_PLANNING_BATCH) fail(`精确排序每批最多 ${MAX_PLANNING_BATCH} 项作业`);
  if (transitions.length !== n || transitions.some(row => row.length !== n || row.some(x => !Number.isFinite(x) || x < 0)) || initial.some(x => !Number.isFinite(x) || x < 0)) fail('无效的顺序成本矩阵');
  const size = 1 << n, dp = Array.from({ length: size }, () => Array(n).fill(Infinity)), previous = Array.from({ length: size }, () => Array(n).fill(-1));
  if (prerequisites.length !== n || prerequisites.some((mask, i) => !Number.isInteger(mask) || mask < 0 || mask >= size || (mask & (1 << i)))) fail('无效的作业前置约束');
  for (let i = 0; i < n; i++) if (!prerequisites[i]) dp[1 << i][i] = initial[i];
  for (let mask = 1; mask < size; mask++) for (let last = 0; last < n; last++) if (Number.isFinite(dp[mask][last])) {
    for (let next = 0; next < n; next++) if (!(mask & (1 << next)) && (mask & prerequisites[next]) === prerequisites[next]) {
      const nextMask = mask | (1 << next), cost = dp[mask][last] + transitions[last][next];
      if (cost < dp[nextMask][next]) { dp[nextMask][next] = cost; previous[nextMask][next] = last; }
    }
  }
  let mask = size - 1, last = dp[mask].indexOf(Math.min(...dp[mask])); const result: number[] = [];
  if (!Number.isFinite(dp[mask][last])) fail('暂存巷道前置约束冲突，无法安排作业顺序');
  while (last >= 0) { result.push(last); const predecessor = previous[mask][last]; mask ^= 1 << last; last = predecessor; }
  return result.reverse();
}

export function createWorkload(data: InventoryData, locations: readonly Location[], options: { warehouseId: string; count: number; mode: 'putaway' | 'retrieve' | 'mixed'; seed: string; destinationAreaId?: string }): WorkRequest[] {
  if (!Number.isInteger(options.count) || options.count < 1 || options.count > MAX_PLANNING_BATCH) fail(`作业数量须为 1–${MAX_PLANNING_BATCH}`);
  const map = new Map(locations.map(l => [l.id, l])), stock = new Map<string, typeof data.stock>();
  const occupied = occupiedLocations(data);
  for (const row of data.stock) { const rows = stock.get(row.handlingUnitId) ?? []; rows.push(row); stock.set(row.handlingUnitId, rows); }
  const eligible = data.handlingUnits.filter(unit => {
    const location = map.get(unit.locationId ?? ''), rows = stock.get(unit.id) ?? [];
    return location?.warehouseId === options.warehouseId && !location.disabled && !stagingBlockers(location, locations, occupied).length && rows.some(row => row.quantity > 0) && !rows.some(row => row.quantity > 0 && row.status === 'quarantine');
  }).sort((a, b) => a.id.localeCompare(b.id));
  const putawayCount = options.mode === 'putaway' ? options.count : options.mode === 'mixed' ? Math.ceil(options.count / 2) : 0;
  const retrieveCount = options.count - putawayCount;
  const selected: WorkRequest[] = [];
  for (const [direction, kind, count] of [['putaway', 'staging', putawayCount], ['retrieve', 'rack', retrieveCount]] as const) {
    const available = shuffled(eligible.filter(unit => map.get(unit.locationId ?? '')?.kind === kind), seededRandom(`${options.seed}:${direction}`));
    if (available.length < count) fail(`${options.warehouseId} 仓只有 ${available.length} 托可用于${direction === 'putaway' ? '入库上架' : '出库集货'}，本次需要 ${count} 托。空托盘、冻结及被外侧货物遮挡的库存未列入测试需求。`);
    for (const unit of available.slice(0, count)) selected.push({ id: `REQ-${String(selected.length + 1).padStart(3, '0')}`, handlingUnitId: unit.id, direction,
      ...(direction === 'retrieve' && options.destinationAreaId ? { allowedAreaIds: [options.destinationAreaId] } : {}) });
  }
  return selected;
}

export function planMoves(data: InventoryData, locations: readonly Location[], requests: WorkRequest[], model: PlanningModel): PlanningComparison {
  validateInventory(data, locations, data.layoutId);
  if (data.handlingUnits.some(unit => unit.transit)) fail('存在在途任务，请先完成或回滚当前执行');
  if (!requests.length || requests.length > MAX_PLANNING_BATCH) fail(`请选择 1–${MAX_PLANNING_BATCH} 项作业`);
  if (![model.emptySpeed, model.loadedSpeed].every(n => Number.isFinite(n) && n > 0) || !Number.isFinite(model.turnSeconds) || model.turnSeconds < 0) fail('无效的设备工时参数');
  if (new Set(requests.map(r => r.id)).size !== requests.length || new Set(requests.map(r => r.handlingUnitId)).size !== requests.length) fail('任务编号或托盘重复，不能重复安排同一托盘');
  const locationMap = new Map(locations.map(l => [l.id, l])), units = new Map(data.handlingUnits.map(u => [u.id, u]));
  const occupied = occupiedLocations(data);
  const sources: Location[] = [], loads: HandlingUnit[] = [];
  for (const request of requests) {
    const unit = units.get(request.handlingUnitId); if (!unit) fail(`未知托盘：${request.handlingUnitId}`);
    const source = locationMap.get(unit.locationId ?? '')!;
    if (source.warehouseId !== model.warehouseId || source.disabled) fail(`源货位 ${source.code} 不在可用的本仓范围`);
    if (stagingBlockers(source, locations, occupied).length) fail(`暂存货位 ${source.code} 被外侧货物或禁用位遮挡，需先安排清障作业`);
    if (!['putaway', 'retrieve'].includes(request.direction) || source.kind !== (request.direction === 'putaway' ? 'staging' : 'rack')) fail(`任务 ${request.id} 的收放方向与源位置不符`);
    const rows = data.stock.filter(row => row.handlingUnitId === unit.id);
    if (!rows.some(row => row.quantity > 0) || rows.some(row => row.quantity > 0 && row.status === 'quarantine')) fail(`托盘 ${unit.id} 为空或含冻结库存`);
    sources.push(source); loads.push(unit);
  }
  const destinations = locations.filter(l => l.warehouseId === model.warehouseId && !l.disabled && l.capacity === 1 && !occupied.has(l.id) && !stagingBlockers(l, locations, occupied).length).sort((a, b) => a.id.localeCompare(b.id));
  for (const direction of ['putaway', 'retrieve'] as const) {
    const need = requests.filter(r => r.direction === direction).length, free = destinations.filter(l => l.kind === (direction === 'putaway' ? 'rack' : 'staging')).length;
    if (free < need) fail(`${direction === 'putaway' ? '货架' : '门前暂存区'}空位不足：需要 ${need}，初始可用 ${free}。本批次不复用作业中释放的货位。`);
  }
  const routes = new Map<string, TravelRoute>();
  const route = (from: Location | null, to: Location) => {
    const key = `${from?.id ?? '@start'}>${to.id}`;
    if (!routes.has(key)) {
      const value = model.route(from, to);
      if (!Number.isFinite(value.metres) || value.metres < 0 || !Number.isFinite(value.turns) || value.turns < 0) fail('路网返回无效成本');
      routes.set(key, value);
    }
    return routes.get(key)!;
  };
  const seconds = (path: TravelRoute, loaded: boolean) => path.metres / (loaded ? model.loadedSpeed : model.emptySpeed) + path.turns * model.turnSeconds;
  const handling = (location: Location) => { const value = model.handlingSeconds(location); if (!Number.isFinite(value) || value < 0) fail('无效的取放工时'); return value; };
  const costs = requests.map((request, i) => destinations.map(destination => {
    const unit = loads[i];
    if (destination.kind !== (request.direction === 'putaway' ? 'rack' : 'staging') || (request.allowedAreaIds && (destination.kind !== 'staging' || !request.allowedAreaIds.includes(destination.areaId)))) return INF;
    if (unit.size.width > destination.size.width || unit.size.depth > destination.size.depth || unit.size.height + unit.loadHeight > destination.size.height + 1e-6) return INF;
    return seconds(route(sources[i], destination), true) + handling(sources[i]) + handling(destination);
  }));
  const assignment = minimumAssignment(costs);
  const dependencies = (assigned: number[]) => assigned.map((destinationIndex, i) => {
    const destination = destinations[destinationIndex]; let mask = 0;
    if (destination.kind !== 'staging') return mask;
    for (let j = 0; j < assigned.length; j++) if (j !== i) {
      const other = destinations[assigned[j]], source = sources[j];
      if ((other.kind === 'staging' && sameLane(destination, other) && other.depthIndex > destination.depthIndex) ||
        (source.kind === 'staging' && sameLane(destination, source) && source.depthIndex > destination.depthIndex)) mask |= 1 << j;
    }
    return mask;
  });
  const bestOrder = minimumOrder(sources.map(source => seconds(route(null, source), false)), sources.map((_, i) => sources.map(source => seconds(route(destinations[assignment[i]], source), false))), dependencies(assignment));
  const evaluate = (assigned: number[], order: number[]): CandidatePlan => {
    let now = 0, emptyMetres = 0, loadedMetres = 0, previous: Location | null = null;
    const prerequisites = dependencies(assigned);
    const liveOccupied = new Set(occupied);
    const moves = order.map(i => {
      const source = sources[i], destination = destinations[assigned[i]], emptyRoute = route(previous, source), loadedRoute = route(source, destination);
      if (stagingBlockers(source, locations, liveOccupied).length || stagingBlockers(destination, locations, liveOccupied).length) fail('作业顺序会穿过已占用暂存位');
      liveOccupied.delete(source.id); liveOccupied.add(destination.id);
      const startSeconds = now, pickupSeconds = now + seconds(emptyRoute, false) + handling(source), handlingTime = handling(source) + handling(destination);
      now = pickupSeconds + seconds(loadedRoute, true) + handling(destination); previous = destination;
      emptyMetres += emptyRoute.metres; loadedMetres += loadedRoute.metres;
      return { requestId: requests[i].id, handlingUnitId: requests[i].handlingUnitId, direction: requests[i].direction, fromId: source.id, toId: destination.id,
        startSeconds, pickupSeconds, endSeconds: now, emptyRoute, loadedRoute, handlingSeconds: handlingTime,
        prerequisiteRequestIds: requests.filter((_, j) => prerequisites[i] & (1 << j)).map(request => request.id) };
    });
    return { moves, seconds: now, emptyMetres, loadedMetres, palletsPerHour: now > 0 ? requests.length * 3600 / now : 0 };
  };
  const optimized = evaluate(assignment, bestOrder);
  let baseline: CandidatePlan | null = null, baselineFailure: string | undefined;
  try {
    const used = new Set<number>(), greedy: number[] = [];
    for (const row of costs) { let best = -1; for (let j = 0; j < row.length; j++) if (!used.has(j) && row[j] < INF / 2 && (best < 0 || row[j] < row[best])) best = j;
      if (best < 0) fail('按需求顺序逐项分配后，无合法空位可用'); used.add(best); greedy.push(best); }
    const prerequisites = dependencies(greedy), order: number[] = []; let done = 0;
    while (order.length < requests.length) {
      const next = requests.findIndex((_, i) => !(done & (1 << i)) && (done & prerequisites[i]) === prerequisites[i]);
      if (next < 0) fail('基线作业前置约束冲突'); order.push(next); done |= 1 << next;
    }
    baseline = evaluate(greedy, order);
  } catch (error) { baselineFailure = (error as Error).message; }
  return { basis: { fingerprint: inventoryFingerprint(data), layoutId: data.layoutId, source: { ...data.source } }, requests: structuredClone(requests),
    model: { version: model.version, warehouseId: model.warehouseId, start: [...model.start], emptySpeed: model.emptySpeed, loadedSpeed: model.loadedSpeed, turnSeconds: model.turnSeconds },
    baseline, ...(baselineFailure ? { baselineFailure } : {}), optimized, recommended: baseline && baseline.seconds < optimized.seconds - 1e-8 ? 'baseline' : 'optimized',
    assignmentMinimumSeconds: assignment.reduce((sum, j, i) => sum + costs[i][j], 0),
    proof: { assignment: 'optimal', orderGivenAssignment: 'optimal', joint: 'not-proven' } };
}
