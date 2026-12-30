import { useState } from 'react';
import type { EntitySelection, InventoryData } from '../../../../shared/twin/inventory';

/** One identity shared by scene picking, search, grid and execution history. */
export function useSelectionState(data: InventoryData) {
  return useState<EntitySelection>(() => data.handlingUnits[0]
    ? { kind: 'handlingUnit', id: data.handlingUnits[0].id }
    : { kind: 'location', id: 'LOC-02-04B-F08-L5-P1' });
}
