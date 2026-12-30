import { createContext, useContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { GenerationRecipe, InventoryData } from '../../../../shared/twin/inventory';
import type { PlanningComparison } from '../../../../shared/twin/optimization';
function usePlanningDraft() {
  const [mode, setMode] = useState<'putaway' | 'retrieve' | 'mixed'>('retrieve'), [count, setCount] = useState(4), [seed, setSeed] = useState('tasks-001');
  const [destinationAreaId, setDestinationAreaId] = useState('');
  const [result, setResult] = useState<{ data: InventoryData; warehouseId: string; comparison: PlanningComparison } | null>(null), [error, setError] = useState('');
  const warehouse = useRef<string | null>(null);
  return { mode, setMode, count, setCount, seed, setSeed, destinationAreaId, setDestinationAreaId, result, setResult, error, setError, warehouse };
}
function useGeneratorDraft() {
  const [seed, setSeed] = useState('warehouse-001'), [all, setAll] = useState(false);
  const [occupancy, setOccupancy] = useState(35), [staging, setStaging] = useState(50), [skuCount, setSkuCount] = useState(8);
  const [quarantine, setQuarantine] = useState(0), [distribution, setDistribution] = useState<GenerationRecipe['distribution']>('uniform');
  const [error, setError] = useState('');
  return { seed, setSeed, all, setAll, occupancy, setOccupancy, staging, setStaging, skuCount, setSkuCount, quarantine, setQuarantine, distribution, setDistribution, error, setError };
}
const PlanningContext = createContext<ReturnType<typeof usePlanningDraft> | null>(null);
const GeneratorContext = createContext<ReturnType<typeof useGeneratorDraft> | null>(null);
/** Keep drafts without keeping large form trees mounted behind the scene. */
export function FeatureDraftProvider({ children }: { children: ReactNode }) {
  const planning = usePlanningDraft(), generator = useGeneratorDraft();
  return <PlanningContext.Provider value={planning}><GeneratorContext.Provider value={generator}>{children}</GeneratorContext.Provider></PlanningContext.Provider>;
}
export function usePlanningState() {
  const value = useContext(PlanningContext); if (!value) throw new Error('Missing planning context'); return value;
}
export function useGeneratorState() {
  const value = useContext(GeneratorContext); if (!value) throw new Error('Missing generator context'); return value;
}
