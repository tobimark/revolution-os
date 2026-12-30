import { parseBusinessFlow } from '../../shared/twin/business-flow';
import type { BusinessFlow } from '../../shared/twin/business-flow';
import sample from '../../logistics-model/data/inventory.sample.json';
import { validateInventory } from '../../shared/twin/inventory';
import type { InventoryData } from '../../shared/twin/inventory';
import { LAYOUT_ID, LOCATIONS, PREVIOUS_LAYOUT_ID } from './location-layout';
import { executionCheckpoint, restoreExecution } from '../../shared/twin/execution';
import type { ExecutionRun } from '../../shared/twin/execution';
import { createPlanningModel } from './warehouse-routing';

export const STORAGE_KEY = 'evolution-os.inventory.v1';
export function parseInventory(input: unknown, allowTransit = false) {
  // v2 only adds locations; every v1 rack ID and coordinate is preserved.
  const old = input && typeof input === 'object' && 'layoutId' in input ? input : null;
  const compatible = old?.layoutId === PREVIOUS_LAYOUT_ID ? { ...old, layoutId: LAYOUT_ID }
    : old?.layoutId === 'logistics-racks-staging-v2' && 'handlingUnits' in old && Array.isArray(old.handlingUnits)
      ? { ...old, layoutId: LAYOUT_ID, handlingUnits: old.handlingUnits.map(unit => unit && typeof unit === 'object' && typeof unit.locationId === 'string'
        ? { ...unit, locationId: unit.locationId.replace(/^(LOC-STAGE-\d{2}-\d{2})-P([12])$/, (_: string, area: string, slot: string) => `${area}-C${slot === '1' ? 1 : 3}-D1`) } : unit) } : input;
  const data = validateInventory(compatible, LOCATIONS, LAYOUT_ID);
  if (!allowTransit && data.handlingUnits.some(u => u.transit)) throw new Error('在途库存需随执行检查点恢复，不能作为静态库存导入');
  return data;
}
export const sampleInventory = () => parseInventory(sample);
export function readInventory(): { data: InventoryData; warning: string; execution: ExecutionRun | null; businessFlow: BusinessFlow | null } {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    const input = text ? JSON.parse(text) : null, data = input ? parseInventory(input, true) : sampleInventory();
    const execution = input?.execution ? readExecutionFile(input) : null;
    if (!execution && data.handlingUnits.some(u => u.transit)) throw new Error('在途库存缺少检查点');
    const businessFlow = execution?.businessFlow ?? (input?.businessFlow ? parseBusinessFlow(input.businessFlow, LOCATIONS) : null);
    return { data, warning: '', execution, businessFlow };
  } catch {
    return { data: sampleInventory(), warning: '本地数据或执行检查点无法读取，已显示样例；原存储未覆盖。', execution: null, businessFlow: null };
  }
}
export const executionFile = (run: ExecutionRun) => ({ ...run.inventory, execution: executionCheckpoint(run), executionEvents: run.events });
export function saveExecution(run: ExecutionRun) {
  // Snapshot and its execution cursor are written together; no two-key partial commit.
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...run.inventory, execution: executionCheckpoint(run) }));
}
export function readExecutionFile(input: unknown): ExecutionRun {
  if (!input || typeof input !== 'object' || !('execution' in input) || !input.execution || typeof input.execution !== 'object') throw new Error('缺少执行检查点');
  const data = parseInventory(input, true), cp = input.execution as ReturnType<typeof executionCheckpoint>;
  return restoreExecution(cp, data, LOCATIONS, createPlanningModel(cp.comparison?.model?.warehouseId));
}
export function exportJson(filename: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
