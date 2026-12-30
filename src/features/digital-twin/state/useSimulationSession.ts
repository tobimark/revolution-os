import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { InventoryData } from '../../../../shared/twin/inventory';
import type { ExecutionRun } from '../../../../shared/twin/execution';
import { advanceTimedExecution, executionLocked } from '../../../../shared/twin/execution';
import type { BusinessFlow } from '../../../../shared/twin/business-flow';
import { readInventory, saveExecution, STORAGE_KEY } from '../../../logistics-model/inventory-data';
import { LOCATIONS } from '../../../logistics-model/location-layout';

function crossedEvent(before?: BusinessFlow, after?: BusinessFlow) {
  return before && after && after.scenario.events.some(event => event.seconds > before.seconds && event.seconds <= after.seconds);
}

export function useSimulationSession(initialInventory: ReturnType<typeof readInventory>, inventoryRef: MutableRefObject<InventoryData>, setInventory: Dispatch<SetStateAction<{ data: InventoryData; warning: string }>>) {
  const [execution, setExecution] = useState<ExecutionRun | null>(initialInventory.execution);
  const executionRef = useRef(execution);
  const [businessFlow, setBusinessFlow] = useState<BusinessFlow | null>(initialInventory.businessFlow);
  const flowRef = useRef(businessFlow);
  const [flowPlaying, setPlaying] = useState(false);
  const playingRef = useRef(false);
  const publishFlow = useCallback((next: BusinessFlow | null, persist = true) => {
    flowRef.current = next; setBusinessFlow(next);
    const run = executionRef.current;
    if (run?.businessFlow && next) {
      const updated = { ...run, businessFlow: next }; executionRef.current = updated; setExecution(updated);
      if (persist) { try { saveExecution(updated); } catch { setInventory(previous => ({ ...previous, warning: 'Could not save this checkpoint. Export the run to keep a copy.' })); } }
    } else if (persist) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...(run?.inventory ?? inventoryRef.current), ...(next ? { businessFlow: next } : {}) })); } catch { setInventory(previous => ({ ...previous, warning: 'Timeline not saved. Export the scenario and inventory.' })); }
    }
  }, [inventoryRef, setInventory]);
  const setFlowPlaying = useCallback((action: SetStateAction<boolean>) => {
    const next = typeof action === 'function' ? action(playingRef.current) : action;
    if (next === playingRef.current) return;
    playingRef.current = next;
    setPlaying(next);
    // Active batches are saved by the execution controls. Standalone clocks
    // must flush their latest frame here, even before the next UI update.
    if (!next && flowRef.current && !executionLocked(executionRef.current)) publishFlow(flowRef.current);
  }, [publishFlow]);
  const [executionSpeed, setExecutionSpeed] = useState(4), [executionFollow, setExecutionFollow] = useState(true);
  const executionSpeedRef = useRef(executionSpeed); executionSpeedRef.current = executionSpeed;
  const publishExecution = useCallback((next: ExecutionRun, persist: boolean) => {
    executionRef.current = next; setExecution(next);
    if (next.businessFlow) { flowRef.current = next.businessFlow; setBusinessFlow(next.businessFlow); }
    let saveWarning = '';
    if (persist) { try { saveExecution(next); } catch { saveWarning = 'This run is only in memory. Export it before closing this tab.'; } }
    setInventory(previous => previous.data === next.inventory && (!persist || previous.warning === saveWarning) ? previous : { data: next.inventory, warning: persist ? saveWarning : previous.warning });
  }, [setInventory]);
  useEffect(() => {
    if (execution?.status !== 'running' && !flowPlaying) return;
    let frame = 0, last = performance.now(), publishedAt = last, savedAt = last;
    const tick = (now: number) => {
      const previous = executionRef.current;
      const delta = Math.max(0, Math.min((now - last) / 1000, .1)) * executionSpeedRef.current;
      last = now;
      if (previous && (previous.status === 'running' || (playingRef.current && previous.status === 'blocked'))) {
        const next = advanceTimedExecution(previous, delta, LOCATIONS);
        // Manual injections can happen between React updates. Only the UI is
        // throttled; both clocks must always refer to the same simulation frame.
        executionRef.current = next;
        if (next.businessFlow) flowRef.current = next.businessFlow;
        const boundary = next.events.length !== previous.events.length || next.status !== previous.status ||
          crossedEvent(previous.businessFlow, next.businessFlow);
        if (boundary || now - publishedAt >= 120) { publishExecution(next, boundary || now - savedAt >= 1000); publishedAt = now; if (boundary || now - savedAt >= 1000) savedAt = now; }
      } else if (playingRef.current && flowRef.current) {
        const before = flowRef.current;
        const next = { ...before, seconds: before.seconds + delta };
        flowRef.current = next;
        const boundary = crossedEvent(before, next);
        if (boundary || now - publishedAt >= 120) { publishFlow(next, boundary || now - savedAt >= 1000); publishedAt = now; if (boundary || now - savedAt >= 1000) savedAt = now; }
      }
      if (executionRef.current?.status === 'running' || playingRef.current) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick); return () => cancelAnimationFrame(frame);
  }, [execution?.status, flowPlaying, publishExecution, publishFlow]);
  return { execution, setExecution, executionRef, businessFlow, setBusinessFlow, flowRef, flowPlaying, setFlowPlaying, executionSpeed, setExecutionSpeed, executionFollow, setExecutionFollow, publishFlow, publishExecution };
}
