import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { advanceTimedExecution, createExecution } from '../../../../shared/twin/execution';
import type { ExecutionRun } from '../../../../shared/twin/execution';
import { LOCATIONS } from '../../../logistics-model/location-layout';
import { createPlanningModel } from '../../../logistics-model/warehouse-routing';
import type { createDemoScenario } from './scenario';

export type DemoScenario = ReturnType<typeof createDemoScenario>;
export type Variant = 'optimized' | 'baseline';
export const DEFAULT_SPEED = 12;

// The presentation owns a disposable session. No demo command can commit to the workspace.
export function useDemo(ready: boolean, pauseWorkspace: () => void) {
  const [scenario, setScenario] = useState<DemoScenario>();
  const [error, setError] = useState(false);
  const [run, setRun] = useState<ExecutionRun | null>(null);
  const live = useRef<ExecutionRun | null>(null);
  const initial = useRef<ExecutionRun | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const [follow, setFollow] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const auto = useRef(new URLSearchParams(location.search).get('demo') === '1');

  useEffect(() => {
    if (!ready) return;
    let current = true;
    import('./scenario').then(({createDemoScenario}) => {
      if (current) setScenario(createDemoScenario());
    }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [ready, attempt]);

  const start = useCallback((variant: Variant = 'optimized') => {
    if (!scenario) return;
    const {inventory, comparison, flow} = scenario;
    const seed = createExecution(inventory, comparison, variant, LOCATIONS,
      createPlanningModel(comparison.model.warehouseId), inventory.source.updatedAt);
    if (!live.current) pauseWorkspace();
    const batch = { ...seed, businessFlow: flow, initialBusinessFlow: flow };
    initial.current = batch;
    live.current = batch;
    setRun(batch); setPlaying(true); setFollow(true); setSpeed(DEFAULT_SPEED);
  }, [scenario, pauseWorkspace]);

  const exit = useCallback(() => {
    live.current = null; initial.current = null; setPlaying(false); setRun(null);
    const url = new URL(location.href);
    if (url.searchParams.has('demo')) {
      url.searchParams.delete('demo');
      history.replaceState(history.state, '', url);
    }
  }, []);

  useEffect(() => {
    if (scenario && auto.current) { auto.current = false; start(); }
  }, [scenario, start]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0, last = performance.now(), drawn = last;
    const step = (now: number) => {
      const prev = live.current;
      if (!prev) return;
      const dt = Math.max(0, Math.min(0.12, (now - last) / 1000));
      last = now;
      const next = advanceTimedExecution(prev, dt * speed, LOCATIONS);
      live.current = next;
      if (next.status !== prev.status || next.cursor !== prev.cursor || now - drawn >= 90) {
        setRun(next); drawn = now;
      }
      if (next.status === 'completed') { setPlaying(false); return; }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed]);

  const total = run && scenario ? run.plan.seconds + scenario.resumeSeconds - scenario.stopSeconds : 0;
  const seek = useCallback((seconds: number) => {
    if (!initial.current) return;
    const next = advanceTimedExecution(initial.current, Math.max(0, Math.min(seconds, total)), LOCATIONS);
    live.current = next; setRun(next); setPlaying(false);
  }, [total]);
  const toggle = useCallback(() => {
    if (!live.current) return;
    if (live.current.status === 'completed') { start(live.current.variant); return; }
    setRun(live.current); setPlaying(prev => !prev);
  }, [start]);
  const active = !!run;
  useEffect(() => {
    if (!active) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') exit();
      if (event.code === 'Space' && !(event.target instanceof HTMLElement && event.target.closest('button,input,select'))) {
        event.preventDefault(); toggle();
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [active, exit, toggle]);
  const focus = run?.tasks.find(t => t.move.requestId === run.resourceTaskId) ?? run?.tasks.at(-1);
  const unitId = focus?.move.handlingUnitId;
  const entity = useMemo(() => unitId ? { kind: 'handlingUnit' as const, id: unitId } : null, [unitId]);
  const detach = useCallback(() => setFollow(false), []);
  return { run, live, scenario, entity, focus, playing, speed, follow, total, start, toggle, seek, exit,
    setSpeed, setFollow, detach, error, retry: () => { setError(false); setAttempt(n => n + 1); } };
}

export type Demo = ReturnType<typeof useDemo>;
