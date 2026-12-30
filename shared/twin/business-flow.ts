import type { Location } from './inventory';
import type { WorkRequest } from './optimization';

export type BusinessEvent = {
  id: string; seconds: number; source: string; sequence: number;
} & ({ kind: 'task.release'; request: WorkRequest & { releaseSeconds: number; priority: number } }
  | { kind: 'location.disable' | 'location.enable'; locationId: string }
  | { kind: 'equipment.disable' | 'equipment.enable'; resourceId: string });
export interface BusinessScenario { version: 1; id: string; warehouseId: string; events: BusinessEvent[] }
export interface BusinessFlow { scenario: BusinessScenario; seconds: number; completedRequestIds: string[] }
function check(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
const word = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 240;
const time = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e9;
// Stable across clients and locales. Source sequence orders ties within each source.
const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const compareBusinessEvents = (a: BusinessEvent, b: BusinessEvent) => a.seconds - b.seconds || cmp(a.source, b.source) || a.sequence - b.sequence || cmp(a.id, b.id);

/** Normalize untrusted JSON. Exact redelivery is a no-op; conflicting identity is rejected atomically. */
export function parseBusinessScenario(input: unknown, locations: readonly Location[]): BusinessScenario {
  check(input && typeof input === 'object', '场景必须是 JSON 对象');
  const s = input as BusinessScenario;
  check(s.version === 1 && word(s.id) && locations.some(l => l.warehouseId === s.warehouseId), '场景版本、编号或仓库无效');
  check(Array.isArray(s.events) && s.events.length <= 5000, '场景事件须为数组，最多 5000 条');
  const ids = new Map<string, BusinessEvent>(), sequences = new Set<string>(), requests = new Set<string>();
  for (const e of s.events) {
    check(e && word(e.id) && word(e.source) && time(e.seconds) && Number.isSafeInteger(e.sequence) && e.sequence >= 0, '事件编号、时间、来源或序号无效');
    let event: BusinessEvent;
    const base = { id: e.id, seconds: e.seconds, source: e.source, sequence: e.sequence };
    if (e.kind === 'task.release') {
      const r = e.request;
      check(r && word(r.id) && word(r.handlingUnitId) && ['putaway', 'retrieve'].includes(r.direction), '任务编号、托盘或方向无效');
      check(r.releaseSeconds === e.seconds && Number.isInteger(r.priority) && r.priority >= 0 && r.priority <= 100, '任务释放时间须与事件一致，优先级须为 0–100');
      check(r.dueSeconds === undefined || (time(r.dueSeconds) && r.dueSeconds >= e.seconds), '交期不能早于任务释放时间');
      check(r.allowedAreaIds === undefined || (Array.isArray(r.allowedAreaIds) && r.allowedAreaIds.length > 0 && r.allowedAreaIds.every(id => word(id) && locations.some(l => l.warehouseId === s.warehouseId && l.kind === 'staging' && l.areaId === id))), '目标暂存区无效');
      event = { ...base, kind: e.kind, request: { id: r.id, handlingUnitId: r.handlingUnitId, direction: r.direction, releaseSeconds: r.releaseSeconds, priority: r.priority,
        ...(r.dueSeconds !== undefined ? { dueSeconds: r.dueSeconds } : {}), ...(r.allowedAreaIds ? { allowedAreaIds: [...r.allowedAreaIds] } : {}) } };
    } else if (e.kind === 'location.disable' || e.kind === 'location.enable') {
      check(locations.some(l => l.id === e.locationId && l.warehouseId === s.warehouseId), '事件引用了未知或跨仓货位');
      event = { ...base, kind: e.kind, locationId: e.locationId };
    } else {
      check((e.kind === 'equipment.disable' || e.kind === 'equipment.enable') && e.resourceId === `FORKLIFT-${s.warehouseId}-01`, '事件类型或设备无效');
      event = { ...base, kind: e.kind, resourceId: e.resourceId };
    }
    const previous = ids.get(event.id);
    if (previous) { check(JSON.stringify(previous) === JSON.stringify(event), `事件编号冲突：${event.id}`); continue; }
    const seqKey = JSON.stringify([event.source, event.sequence]);
    check(!sequences.has(seqKey), '同一来源的事件序号重复'); sequences.add(seqKey);
    if (event.kind === 'task.release') { check(!requests.has(event.request.id), `任务重复释放：${event.request.id}`); requests.add(event.request.id); }
    ids.set(event.id, event);
  }
  return { version: 1, id: s.id, warehouseId: s.warehouseId, events: [...ids.values()].sort(compareBusinessEvents) };
}
export function createBusinessFlow(input: unknown, locations: readonly Location[]): BusinessFlow {
  return { scenario: parseBusinessScenario(input, locations), seconds: 0, completedRequestIds: [] };
}
export function parseBusinessFlow(input: unknown, locations: readonly Location[]): BusinessFlow {
  check(input && typeof input === 'object', '缺少业务时间轴');
  const f = input as BusinessFlow, scenario = parseBusinessScenario(f.scenario, locations);
  check(time(f.seconds) && Array.isArray(f.completedRequestIds) && new Set(f.completedRequestIds).size === f.completedRequestIds.length && f.completedRequestIds.every(id => scenario.events.some(e => e.kind === 'task.release' && e.request.id === id && e.seconds <= f.seconds)), '业务时钟或已完成任务无效');
  return { scenario, seconds: f.seconds, completedRequestIds: [...f.completedRequestIds] };
}
export const appliedBusinessEvents = (flow: BusinessFlow) => flow.scenario.events.filter(e => e.seconds <= flow.seconds);
export function businessLocations(flow: BusinessFlow, locations: readonly Location[]): Location[] {
  const disabled = new Map<string, boolean>();
  for (const e of appliedBusinessEvents(flow)) if (e.kind === 'location.disable' || e.kind === 'location.enable') disabled.set(e.locationId, e.kind === 'location.disable');
  return locations.map(l => disabled.has(l.id) ? { ...l, disabled: l.disabled || disabled.get(l.id)! } : l);
}
export function equipmentAvailable(flow: BusinessFlow): boolean {
  let available = true;
  for (const e of appliedBusinessEvents(flow)) if (e.kind === 'equipment.disable' || e.kind === 'equipment.enable') available = e.kind === 'equipment.enable';
  return available;
}
export function pendingBusinessRequests(flow: BusinessFlow): WorkRequest[] {
  return appliedBusinessEvents(flow).filter((e): e is Extract<BusinessEvent, { kind: 'task.release' }> => e.kind === 'task.release' && !flow.completedRequestIds.includes(e.request.id))
    .map(e => e.request).sort((a, b) => b.priority - a.priority || a.releaseSeconds - b.releaseSeconds || cmp(a.id, b.id));
}
export function injectBusinessEvents(flow: BusinessFlow, events: unknown[], locations: readonly Location[]): BusinessFlow {
  const scenario = parseBusinessScenario({ ...flow.scenario, events: [...flow.scenario.events, ...events] }, locations);
  const existing = new Set(flow.scenario.events.map(e => e.id));
  check(scenario.events.every(e => existing.has(e.id) || e.seconds > flow.seconds), '新注入事件必须晚于当前仿真时间');
  return { ...flow, scenario };
}
