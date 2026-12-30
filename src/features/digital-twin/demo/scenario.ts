import { createBusinessFlow } from '../../../../shared/twin/business-flow';
import { generateInventory } from '../../../../shared/twin/generator';
import { createWorkload, planMoves } from '../../../../shared/twin/optimization';
import { LAYOUT_ID, LOCATIONS } from '../../../logistics-model/location-layout';
import { createPlanningModel } from '../../../logistics-model/warehouse-routing';

/** Each run starts from an independent, reproducible snapshot, never the operator's inventory. */
export function createDemoScenario() {
  const inventory = generateInventory({
    version: 1, seed: 'EVOLUTION-OS', asOf: '2026-12-30T08:00:00+08:00',
    warehouseIds: ['01', '02', '03'], occupancyPercent: 35, stagingPercent: 40,
    skuCount: 24, distribution: 'uniform', quarantinePercent: 3,
  }, LOCATIONS, LAYOUT_ID);

  const warehouseId = '02';
  const model = createPlanningModel(warehouseId);
  const requests = createWorkload(inventory, LOCATIONS, {
    warehouseId, count: 6, mode: 'mixed', seed: 'SHIFT-44',
  }).map(request => ({ ...request, releaseSeconds: 0, priority: 0 }));
  const result = planMoves(inventory, LOCATIONS, requests, model);
  if (!result.baseline) throw new Error(result.baselineFailure ?? 'No baseline plan available for this demo.');
  const comparison = { ...result, baseline: result.baseline };

  // Interrupt the first loaded journey after 40% of its driving and turning time.
  const first = comparison[comparison.recommended].moves[0];
  const travel = first.loadedRoute.metres / model.loadedSpeed + first.loadedRoute.turns * model.turnSeconds;
  const stopSeconds = Math.round(first.pickupSeconds + travel * 0.4);
  const resumeSeconds = stopSeconds + 48;
  const resourceId = `FORKLIFT-${warehouseId}-01`;
  const flow = createBusinessFlow({
    version: 1, id: 'DEMO-SHIFT-02', warehouseId,
    events: [
      ...requests.map((request, i) => ({
        id: `RELEASE-${request.id}`, kind: 'task.release', seconds: request.releaseSeconds,
        source: 'orders', sequence: i + 1, request,
      })),
      { id: 'STOP-01', kind: 'equipment.disable', seconds: stopSeconds, source: 'equipment', sequence: 1, resourceId },
      { id: 'RESUME-01', kind: 'equipment.enable', seconds: resumeSeconds, source: 'equipment', sequence: 2, resourceId },
    ],
  }, LOCATIONS);
  return { inventory, comparison, flow, stopSeconds, resumeSeconds };
}
