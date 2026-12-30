import { businessLocations, equipmentAvailable, parseBusinessFlow } from './business-flow';
import type { BusinessFlow } from './business-flow';
import { validateInventory } from './inventory';
import type { DataChange, InventoryData, Location } from './inventory';
import { inventoryFingerprint, planMoves } from './optimization';
import type { CandidatePlan, PlannedMove, PlanningComparison, PlanningModel, Point2, TravelRoute } from './optimization';
import { occupiedLocations, stagingBlockers } from './staging-access';

export type RunStatus = 'running' | 'paused' | 'blocked' | 'completed' | 'rolledBack';
export type TaskStatus = 'reserved' | 'emptyTravel' | 'picking' | 'loadedTravel' | 'placing' | 'completed' | 'cancelled';
type StepKind = 'task.started' | 'source.arrived' | 'unit.picked' | 'loaded.departed' | 'destination.arrived' | 'unit.placed' | 'task.completed';
export interface ExecutionEvent {
  seq: number; kind: StepKind | 'run.created' | 'position.reserved' | 'run.blocked' | 'run.completed' | 'run.rolledBack';
  seconds: number; at: string; resourceId: string; taskId?: string; handlingUnitId?: string; fromId?: string; toId?: string; reason: string;
}
interface Step { seconds: number; kind: StepKind; taskIndex: number }
export interface ExecutionTask { move: PlannedMove; status: TaskStatus }
export interface ExecutionRun {
  version: 1; id: string; startedAt: string; status: RunStatus; reason: string; elapsedSeconds: number;
  businessFlow?: BusinessFlow; initialBusinessFlow?: BusinessFlow;
  comparison: PlanningComparison; variant: 'baseline' | 'optimized'; plan: CandidatePlan;
  resourceId: string; resourceTaskId: string | null;
  tasks: ExecutionTask[]; reservations: { locationId: string; taskId: string; kind: 'source' | 'destination' }[];
  events: ExecutionEvent[]; steps: Step[]; cursor: number; inventory: InventoryData; initialInventory: InventoryData;
}
export interface ExecutionCheckpoint {
  version: 1; id: string; startedAt: string; status: RunStatus; reason: string; elapsedSeconds: number;
  businessFlow?: BusinessFlow; initialBusinessFlow?: BusinessFlow; cursor: number;
  comparison: PlanningComparison; variant: 'baseline' | 'optimized'; initialChanges: DataChange[];
  initialSchemaVersion: InventoryData['schemaVersion']; events?: ExecutionEvent[];
}
export interface ExecutionPose {
  taskId: string | null; handlingUnitId: string | null; warehouseId: string; phase: string;
  x: number; z: number; yaw: number; lift: number; reach: number;
  load: { x: number; y: number; z: number; yaw: number } | null;
}
const EPS = 1e-7, TRAVEL_HEIGHT = .28;
function require(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
const at = (run: ExecutionRun, seconds: number) => new Date(Date.parse(run.startedAt) + seconds * 1000).toISOString();
function append(run: ExecutionRun, kind: ExecutionEvent['kind'], seconds: number, reason: string, move?: PlannedMove) {
  run.events = [...run.events, { seq: run.events.length + 1, kind, seconds, at: at(run, seconds), resourceId: run.resourceId, reason,
    ...(move ? { taskId: move.requestId, handlingUnitId: move.handlingUnitId, fromId: move.fromId, toId: move.toId } : {}) }];
}
function handlingStart(move: PlannedMove, location: Location, model: PlanningModel, source: boolean) {
  return (source ? move.pickupSeconds : move.endSeconds) - model.handlingSeconds(location);
}
function attachTime(move: PlannedMove, location: Location, model: PlanningModel, source: boolean, floorY: number) {
  return handlingStart(move, location, model, source) + Math.max(0, location.position.y - floorY) / .65 + 4.5;
}

/** Re-solve and verify the preview at admission; never execute caller-supplied paths blindly. */
export function createExecution(data: InventoryData, comparison: PlanningComparison, variant: 'baseline' | 'optimized', locations: readonly Location[], model: PlanningModel, startedAt: string, id = `RUN-${Date.parse(startedAt).toString(36)}`): ExecutionRun {
  require(Number.isFinite(Date.parse(startedAt)) && /(?:Z|[+-]\d\d:\d\d)$/.test(startedAt), '执行起始时间必须包含时区');
  require(typeof id === 'string' && id.length > 0 && id.length <= 240, '执行编号无效');
  require(comparison.basis.fingerprint === inventoryFingerprint(data), '库存已经变化，请重新计算方案');
  const canonical = planMoves(data, locations, comparison.requests, model);
  require(JSON.stringify(canonical.model) === JSON.stringify(comparison.model), '设备或路网参数已经变化，请重新计算方案');
  require(variant === 'baseline' || variant === 'optimized', '未知执行方案');
  const plan = canonical[variant]; require(plan, '此方案不可执行');
  require(JSON.stringify(plan) === JSON.stringify(comparison[variant]), '规划明细已被修改，请重新计算方案');
  const map = new Map(locations.map(l => [l.id, l])), floorY = Math.min(...locations.map(l => l.position.y));
  const steps: Step[] = plan.moves.flatMap((move, taskIndex) => {
    const source = map.get(move.fromId)!, destination = map.get(move.toId)!;
    return [
      { seconds: move.startSeconds, kind: 'task.started', taskIndex },
      { seconds: handlingStart(move, source, model, true), kind: 'source.arrived', taskIndex },
      { seconds: attachTime(move, source, model, true, floorY), kind: 'unit.picked', taskIndex },
      { seconds: move.pickupSeconds, kind: 'loaded.departed', taskIndex },
      { seconds: handlingStart(move, destination, model, false), kind: 'destination.arrived', taskIndex },
      { seconds: attachTime(move, destination, model, false, floorY), kind: 'unit.placed', taskIndex },
      { seconds: move.endSeconds, kind: 'task.completed', taskIndex },
    ] as Step[];
  });
  for (let i = 1; i < steps.length; i++) require(steps[i].seconds + EPS >= steps[i - 1].seconds, '取放时间不足以执行当前设备动作');
  const initial = validateInventory(data, locations, data.layoutId);
  const run: ExecutionRun = { version: 1, id, startedAt, status: 'running', reason: '', elapsedSeconds: 0, comparison: canonical, variant, plan,
    resourceId: `FORKLIFT-${model.warehouseId}-01`, resourceTaskId: null,
    tasks: plan.moves.map(move => ({ move, status: 'reserved' })),
    reservations: plan.moves.flatMap(move => [{ locationId: move.fromId, taskId: move.requestId, kind: 'source' as const }, { locationId: move.toId, taskId: move.requestId, kind: 'destination' as const }]),
    events: [], steps, cursor: 0, inventory: initial, initialInventory: initial };
  append(run, 'run.created', 0, `采用 ${variant} 方案；快照 ${canonical.basis.fingerprint}；预占单叉车及全部源/目标货位`);
  for (const move of plan.moves) append(run, 'position.reserved', 0, '预占源货位和目标货位，防止重复分配', move);
  return advanceExecution(run, 0, locations);
}

function gate(run: ExecutionRun, step: Step, locations: readonly Location[]): string {
  const move = run.tasks[step.taskIndex].move, unit = run.inventory.handlingUnits.find(u => u.id === move.handlingUnitId);
  const source = locations.find(l => l.id === move.fromId), target = locations.find(l => l.id === move.toId);
  if (!unit || !source || !target) return '任务引用的托盘或货位不存在';
  if (step.kind === 'task.started' || step.kind === 'source.arrived' || step.kind === 'unit.picked') {
    if (unit.locationId !== source.id) return '源托盘位置已变化';
    if (source.disabled) return '源货位已禁用';
    if (stagingBlockers(source, locations, occupiedLocations(run.inventory)).length) return '源货位被外侧托盘或禁用位置遮挡';
    const stock = run.inventory.stock.filter(s => s.handlingUnitId === unit.id && s.quantity > 0);
    if (!stock.length || stock.some(s => s.status === 'quarantine')) return '源库存为空或已冻结';
  }
  if (step.kind !== 'task.completed') {
    if (target.disabled) return '目标货位已禁用';
    if (target.capacity !== 1) return '目标货位容量已变化';
    if (run.inventory.handlingUnits.some(u => u.locationId === target.id && u.id !== unit.id)) return '目标货位已被占用';
    if (stagingBlockers(target, locations, occupiedLocations(run.inventory)).length) return '目标货位被外侧托盘或禁用位置遮挡';
    if (unit.size.width > target.size.width + EPS || unit.size.depth > target.size.depth + EPS || unit.size.height + unit.loadHeight > target.size.height + EPS) return '目标货位尺寸不满足当前载荷';
    if (!run.reservations.some(r => r.taskId === move.requestId && r.kind === 'destination' && r.locationId === target.id)) return '目标货位预占已失效';
  }
  if (['loaded.departed', 'destination.arrived', 'unit.placed'].includes(step.kind) && (unit.locationId !== null || unit.transit?.taskId !== move.requestId || unit.transit.runId !== run.id)) return '在途载荷与当前任务不一致';
  return '';
}

/** Consume every crossed business boundary once, even for large timesteps. */
export function advanceExecution(input: ExecutionRun, deltaSeconds: number, locations: readonly Location[], cursorLimit = Infinity): ExecutionRun {
  require(Number.isFinite(deltaSeconds) && deltaSeconds >= 0, '仿真步长必须是有效非负数');
  if (input.status !== 'running') return input;
  const targetTime = Math.min(input.plan.seconds, input.elapsedSeconds + deltaSeconds);
  let run = { ...input, elapsedSeconds: targetTime };
  while (run.cursor < run.steps.length && run.cursor < cursorLimit && run.steps[run.cursor].seconds <= targetTime + EPS) {
    const step = run.steps[run.cursor], task = run.tasks[step.taskIndex], move = task.move;
    const reason = gate(run, step, locations);
    if (reason) { run = { ...run, status: 'blocked', reason, elapsedSeconds: step.seconds }; append(run, 'run.blocked', step.seconds, reason, move); return run; }
    const tasks = run.tasks.map(task => ({ ...task })); run = { ...run, tasks, cursor: run.cursor + 1 };
    const active = tasks[step.taskIndex];
    if (step.kind === 'task.started') { active.status = 'emptyTravel'; run.resourceTaskId = move.requestId; }
    if (step.kind === 'source.arrived') active.status = 'picking';
    if (step.kind === 'unit.picked') {
      run.inventory = { ...run.inventory, schemaVersion: 2, handlingUnits: run.inventory.handlingUnits.map(unit => unit.id === move.handlingUnitId
        ? { ...unit, locationId: null, transit: { runId: run.id, taskId: move.requestId, resourceId: run.resourceId, fromId: move.fromId, toId: move.toId } } : unit) };
      run.reservations = run.reservations.filter(r => !(r.taskId === move.requestId && r.kind === 'source'));
    }
    if (step.kind === 'loaded.departed') active.status = 'loadedTravel';
    if (step.kind === 'destination.arrived') active.status = 'placing';
    if (step.kind === 'unit.placed') {
      run.inventory = { ...run.inventory, handlingUnits: run.inventory.handlingUnits.map(unit => {
        if (unit.id !== move.handlingUnitId) return unit;
        const { transit: _transit, ...rest } = unit; return { ...rest, locationId: move.toId };
      }), changes: [...run.inventory.changes, { at: at(run, step.seconds), action: 'move' as const, entityId: move.handlingUnitId, before: move.fromId, after: move.toId }].slice(-100) };
    }
    if (step.kind === 'task.completed') {
      active.status = 'completed'; run.resourceTaskId = null;
      run.reservations = run.reservations.filter(r => r.taskId !== move.requestId);
    }
    append(run, step.kind, step.seconds, STEP_LABELS[step.kind], move);
  }
  if (run.cursor === run.steps.length) { run.status = 'completed'; append(run, 'run.completed', run.plan.seconds, '全部任务完成，货位与叉车预占已释放'); }
  return run;
}
export const STEP_LABELS: Record<StepKind, string> = {
  'task.started': '开始任务，叉车空驶至源货位', 'source.arrived': '抵达源货位，升叉并伸入',
  'unit.picked': '完成取货，释放源货位，托盘转为在途', 'loaded.departed': '收叉降至运输高度，开始载货行驶',
  'destination.arrived': '抵达目标货位，升叉并放货', 'unit.placed': '完成放货，目标货位占用，解除在途状态',
  'task.completed': '收叉结束，释放目标预占，任务完成',
};
export function pauseExecution(run: ExecutionRun): ExecutionRun { return run.status === 'running' ? { ...run, status: 'paused' } : run; }
export function resumeExecution(run: ExecutionRun): ExecutionRun { return ['paused', 'blocked'].includes(run.status) ? { ...run, status: 'running', reason: '' } : run; }
export function rollbackExecution(run: ExecutionRun): ExecutionRun {
  if (run.status === 'rolledBack') return run;
  const next: ExecutionRun = { ...run, status: 'rolledBack', reason: '', inventory: run.initialInventory, reservations: [], resourceTaskId: null,
    tasks: run.tasks.map(task => ({ ...task, status: 'cancelled' })),
    ...(run.initialBusinessFlow ? { businessFlow: { ...run.initialBusinessFlow, scenario: run.businessFlow!.scenario } } : {}) };
  append(next, 'run.rolledBack', run.elapsedSeconds, '回滚本批本地演练至执行前快照，保留原始执行事件'); return next;
}
export const executionLocked = (run: ExecutionRun | null) => !!run && ['running', 'paused', 'blocked'].includes(run.status);

export function executionCheckpoint(run: ExecutionRun): ExecutionCheckpoint {
  return { version: 1, id: run.id, startedAt: run.startedAt, status: run.status, reason: run.reason, elapsedSeconds: run.elapsedSeconds,
    cursor: run.cursor, comparison: run.comparison, variant: run.variant, initialChanges: run.initialInventory.changes,
    initialSchemaVersion: run.initialInventory.schemaVersion, events: run.events,
    ...(run.businessFlow ? { businessFlow: run.businessFlow, initialBusinessFlow: run.initialBusinessFlow } : {}) };
}
/** Initial stock is reconstructed from immutable move sources; avoid duplicating a full warehouse in localStorage. */
export function restoreExecution(input: unknown, current: InventoryData, locations: readonly Location[], model: PlanningModel): ExecutionRun {
  require(input && typeof input === 'object', '执行检查点缺失'); const cp = input as ExecutionCheckpoint;
  require(cp.version === 1 && ['running', 'paused', 'blocked', 'completed', 'rolledBack'].includes(cp.status), '执行检查点版本或状态无效');
  require(cp.variant === 'baseline' || cp.variant === 'optimized', '执行方案类型无效');
  require(cp.comparison?.[cp.variant] && Array.isArray(cp.initialChanges), '执行检查点不完整');
  const sourceMap = new Map(cp.comparison[cp.variant]!.moves.map(move => [move.handlingUnitId, move.fromId]));
  const initial = validateInventory({ ...current, schemaVersion: cp.initialSchemaVersion, changes: cp.initialChanges, handlingUnits: current.handlingUnits.map(unit => {
    const source = sourceMap.get(unit.id); if (!source) return unit;
    const { transit: _transit, ...rest } = unit; return { ...rest, locationId: source };
  }) }, locations, current.layoutId);
  const initialFlow = cp.initialBusinessFlow ? parseBusinessFlow(cp.initialBusinessFlow, locations) : undefined;
  const flow = cp.businessFlow ? parseBusinessFlow(cp.businessFlow, locations) : undefined;
  require(!!initialFlow === !!flow, '业务时间轴检查点不完整');
  if (flow && initialFlow) {
    require(flow.scenario.id === initialFlow.scenario.id && flow.scenario.warehouseId === cp.comparison.model.warehouseId && flow.seconds >= initialFlow.seconds, '业务时间轴与执行不一致');
    // parseBusinessFlow has already normalized fields and rejected conflicting IDs.
    const remaining = new Map(flow.scenario.events.map(event => [event.id, event]));
    for (const original of initialFlow.scenario.events) {
      const match = remaining.get(original.id);
      require(match && JSON.stringify(match) === JSON.stringify(original), '初始业务事件被修改');
      remaining.delete(original.id);
    }
    for (const injected of remaining.values()) require(injected.seconds > initialFlow.seconds, '新增事件早于执行起点');
  }
  const admissionLocations = initialFlow ? businessLocations(initialFlow, locations) : locations;
  const admitted = createExecution(initial, cp.comparison, cp.variant, admissionLocations, model, cp.startedAt, cp.id);
  require(Number.isFinite(cp.elapsedSeconds) && cp.elapsedSeconds >= 0 && cp.elapsedSeconds <= admitted.plan.seconds + EPS, '执行检查点时间越界');
  require(Number.isInteger(cp.cursor) && cp.cursor >= admitted.cursor && cp.cursor <= admitted.steps.length, '执行检查点事件游标无效');
  let run = advanceExecution(admitted, cp.elapsedSeconds, admissionLocations, cp.cursor);
  require(run.cursor === cp.cursor && (run.steps[cp.cursor]?.seconds ?? Infinity) + EPS >= cp.elapsedSeconds, '执行检查点时间与事件不一致');
  if (cp.status === 'rolledBack') run = rollbackExecution(run);
  require(JSON.stringify(run.inventory) === JSON.stringify(current), '执行检查点与库存不一致，拒绝恢复');
  if (cp.events !== undefined) {
    require(Array.isArray(cp.events) && cp.events.length <= 5000, '执行事件记录无效');
    const kinds = new Set<ExecutionEvent['kind']>(['run.created', 'position.reserved', 'run.blocked', 'run.completed', 'run.rolledBack', ...Object.keys(STEP_LABELS) as StepKind[]]);
    for (const [i, event] of cp.events.entries()) {
      require(event && kinds.has(event.kind) && event.seq === i + 1 && typeof event.reason === 'string' && event.reason.length <= 500, '执行事件编号或内容无效');
      require(Number.isFinite(event.seconds) && event.seconds >= (cp.events[i - 1]?.seconds ?? 0) && event.seconds <= cp.elapsedSeconds + EPS && event.at === at(run, event.seconds), '执行事件时间无效');
      require(event.resourceId === run.resourceId, '执行事件设备不匹配');
      if (event.taskId) { const move = run.plan.moves.find(m => m.requestId === event.taskId); require(move && move.handlingUnitId === event.handlingUnitId && move.fromId === event.fromId && move.toId === event.toId, '执行事件对象不匹配'); }
    }
    const business = (events: ExecutionEvent[]) => events.filter(e => e.kind !== 'run.blocked').map(({ seq: _seq, ...event }) => event);
    require(JSON.stringify(business(cp.events)) === JSON.stringify(business(run.events)), '执行事件与可重建的业务过程不一致');
    run = { ...run, events: structuredClone(cp.events) };
  }
  if (flow && initialFlow) {
    const expectedCompleted = [...new Set([...initialFlow.completedRequestIds, ...(cp.status === 'completed' ? run.tasks.map(t => t.move.requestId) : [])])].sort();
    require(JSON.stringify([...flow.completedRequestIds].sort()) === JSON.stringify(expectedCompleted), '业务队列完成状态与执行不一致');
    if (cp.status !== 'rolledBack') {
      const startFlow = { ...initialFlow, scenario: flow.scenario };
      const probe = advanceTimedExecution({ ...admitted, businessFlow: startFlow, initialBusinessFlow: startFlow }, flow.seconds - initialFlow.seconds, locations);
      require(probe.cursor === cp.cursor && Math.abs(probe.elapsedSeconds - cp.elapsedSeconds) < EPS, '业务时钟与执行进度不一致');
    }
    run = { ...run, businessFlow: flow, initialBusinessFlow: initialFlow };
  }
  if (run.status !== 'completed' && run.status !== 'rolledBack') run = { ...run, status: 'paused', reason: '已从最近事件检查点恢复，等待继续' };
  return run;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
const heading = (a: Point2, b: Point2) => -Math.atan2(b[1] - a[1], b[0] - a[0]);
export function routePose(path: TravelRoute, elapsed: number, speed: number, turnSeconds: number) {
  const points = path.points; require(points.length > 0, '执行路径为空');
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], duration = Math.hypot(b[0] - a[0], b[1] - a[1]) / speed, yaw = heading(a, b);
    if (elapsed <= duration) return { x: mix(a[0], b[0], duration ? elapsed / duration : 1), z: mix(a[1], b[1], duration ? elapsed / duration : 1), yaw };
    elapsed -= duration;
    if (i < points.length - 1) {
      const nextYaw = heading(b, points[i + 1]), angle = Math.atan2(Math.sin(nextYaw - yaw), Math.cos(nextYaw - yaw));
      if (elapsed <= turnSeconds) return { x: b[0], z: b[1], yaw: yaw + angle * (turnSeconds ? elapsed / turnSeconds : 1) };
      elapsed -= turnSeconds;
    }
  }
  const end = points.at(-1)!; return { x: end[0], z: end[1], yaw: points.length > 1 ? heading(points.at(-2)!, end) : 0 };
}

/** Rendering samples the same clock, routes and pick/place boundaries used by the ledger. */
export function executionPose(run: ExecutionRun, locations: readonly Location[], model: PlanningModel): ExecutionPose {
  const task = run.tasks.find(task => task.move.requestId === run.resourceTaskId) ?? [...run.tasks].reverse().find(task => task.status === 'completed') ?? run.tasks[0];
  const move = task.move, from = locations.find(l => l.id === move.fromId)!, to = locations.find(l => l.id === move.toId)!;
  const floorY = Math.min(...locations.map(l => l.position.y)), time = run.elapsedSeconds;
  const carrying = run.inventory.handlingUnits.find(unit => unit.transit?.taskId === move.requestId);
  const pickupPoint = move.emptyRoute.points.at(-1)!;
  const pickupYaw = heading(pickupPoint, [from.position.x, from.position.z]);
  const base = { taskId: run.resourceTaskId, handlingUnitId: carrying?.id ?? null, warehouseId: model.warehouseId, reach: 0, lift: TRAVEL_HEIGHT, load: null as ExecutionPose['load'] };
  if (time < handlingStart(move, from, model, true)) {
    return { ...base, ...routePose(move.emptyRoute, time - move.startSeconds, model.emptySpeed, model.turnSeconds), phase: '空驶' };
  }
  if (time >= move.pickupSeconds && time < handlingStart(move, to, model, false)) {
    const pose = routePose(move.loadedRoute, time - move.pickupSeconds, model.loadedSpeed, model.turnSeconds);
    return { ...base, ...pose, phase: '载货行驶', load: carrying ? { x: pose.x + Math.cos(pose.yaw) * .6, y: floorY + TRAVEL_HEIGHT, z: pose.z - Math.sin(pose.yaw) * .6, yaw: pose.yaw - pickupYaw } : null };
  }
  const source = time < move.pickupSeconds, location = source ? from : to;
  const point = source ? move.emptyRoute.points.at(-1)! : move.loadedRoute.points.at(-1)!;
  const duration = time - handlingStart(move, location, model, source), height = Math.max(0, location.position.y - floorY);
  const up = height / .65, attachment = up + 4.5, out = attachment + 4.5, down = out + height / .48;
  const extension = duration < up ? 0 : duration < attachment ? (duration - up) / 4.5 : duration < out ? 1 - (duration - attachment) / 4.5 : 0;
  const lift = duration < up ? mix(TRAVEL_HEIGHT, height, duration / up)
    : !source && !up && duration < attachment ? mix(TRAVEL_HEIGHT, height, duration / 4.5)
      : duration < out ? height : mix(height, TRAVEL_HEIGHT, (duration - out) / Math.max(down - out, 4.5));
  const slotYaw = heading(point, [location.position.x, location.position.z]);
  const path = move.loadedRoute.points;
  const travelYaw = path.length > 1 ? source ? heading(path[0], path[1]) : heading(path.at(-2)!, path.at(-1)!) : slotYaw;
  const angle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.max(0, Math.min(1, t));
  // Use the service allowance for alignment; the carried pallet stays continuous
  // when switching between route travel and pick/place presentation.
  const yaw = source ? angle(slotYaw, travelYaw, (duration - down) / 9) : angle(travelYaw, slotYaw, duration / attachment);
  let load: ExecutionPose['load'] = null;
  if (carrying) {
    const distance = Math.hypot(location.position.x - point[0], location.position.z - point[1]);
    const front = Math.min(.6, distance), reach = mix(front, distance, extension);
    load = { x: point[0] + Math.cos(yaw) * reach, y: floorY + lift, z: point[1] - Math.sin(yaw) * reach, yaw: yaw - pickupYaw };
  }
  return { ...base, x: point[0], z: point[1], yaw, lift: Math.max(0, lift), reach: extension * .75, load,
    phase: run.status === 'completed' ? '完成' : source ? carrying ? '收叉 / 降叉' : '升叉 / 取货' : carrying ? '升叉 / 放货' : '收叉 / 完成' };
}

/** Business clock continues while constraints block the vehicle; manual pause freezes both.
 * Events at a timestamp are applied before pick/place boundaries at that timestamp.
 */
export function advanceTimedExecution(input: ExecutionRun, delta: number, locations: readonly Location[]): ExecutionRun {
  if (!input.businessFlow) return advanceExecution(input, delta, locations);
  require(Number.isFinite(delta) && delta >= 0, '仿真步长必须是有效非负数');
  if (!['running', 'blocked'].includes(input.status)) return input;
  let run = input;
  const end = input.businessFlow.seconds + delta;
  require(end <= 1e9, '业务仿真时间超出范围');
  const times = [...new Set(input.businessFlow.scenario.events.filter(e => e.seconds > input.businessFlow!.seconds && e.seconds <= end).map(e => e.seconds))];
  if (!times.includes(end)) times.push(end);
  for (const seconds of times) {
    const before = run.businessFlow!, dt = seconds - before.seconds, inputElapsed = run.elapsedSeconds;
    const currentLocations = businessLocations(before, locations);
    if (equipmentAvailable(before) && run.status === 'running') {
      const hasEvent = before.scenario.events.some(e => e.seconds === seconds);
      const limit = hasEvent ? run.steps.findIndex((s, i) => i >= run.cursor && s.seconds >= run.elapsedSeconds + dt - EPS) : -1;
      run = advanceExecution(run, dt, currentLocations, limit < 0 ? Infinity : limit);
    }
    const clock = run.status === 'completed' ? before.seconds + run.elapsedSeconds - inputElapsed : seconds;
    const flow = { ...before, seconds: clock };
    run = { ...run, businessFlow: flow };
    if (!equipmentAvailable(flow) && run.status === 'running') {
      run = { ...run, status: 'blocked', reason: '业务事件：设备已停用，等待设备恢复' };
      append(run, 'run.blocked', run.elapsedSeconds, run.reason);
    }
    const restored = flow.scenario.events.some(e => e.seconds === seconds && (e.kind === 'equipment.enable' || e.kind === 'location.enable'));
    if (restored && run.status === 'blocked' && equipmentAvailable(flow)) run = resumeExecution(run);
    if (run.status === 'running') run = advanceExecution(run, 0, businessLocations(flow, locations));
    if (run.status === 'completed') {
      run = { ...run, businessFlow: { ...flow, completedRequestIds: [...new Set([...flow.completedRequestIds, ...run.tasks.map(t => t.move.requestId)])] } };
      break;
    }
  }
  return run;
}
