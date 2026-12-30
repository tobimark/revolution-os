import { useLayoutEffect, useRef } from 'react';
import { History, ListChecks, Pause, Play, RotateCcw, SlidersHorizontal, Zap } from 'lucide-react';
import { executionPresentation } from '../state/executionPresentation';
import { executionActions } from '../state/executionActions';
import type { ExecutionControls } from './SimulationControls';
import { StatusBadge } from '../ui/controls';
import { english } from '../ui/english';

export function SimulationTimeline({ controls, onEvents, onHistory, onDetails, flowSeconds }: {
  controls: ExecutionControls; onEvents: () => void; onHistory: () => void; onDetails: () => void; flowSeconds?: number;
}) {
  const run = controls.run, info = run ? executionPresentation(run) : null;
  const allowed = executionActions(run);
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = ref.current, workspace = element?.closest<HTMLElement>('.digital-twin-workspace');
    if (!element || !workspace) return;
    const measure = () => workspace.style.setProperty('--ws-timeline-height', `${element.getBoundingClientRect().height}px`);
    const observer = new ResizeObserver(measure); observer.observe(element); measure();
    return () => { observer.disconnect(); workspace.style.removeProperty('--ws-timeline-height'); };
  }, []);
  const progress = run ? Math.min(100, run.status === 'rolledBack' ? 0 : (run.elapsedSeconds / Math.max(run.plan.seconds, 1)) * 100) : 0;
  return <section ref={ref} className="simulation-timeline" aria-label="Simulation controls"
    data-status={run?.status ?? 'idle'} data-run-id={run?.id}>
    <div className="timeline-state">
      <StatusBadge tone={run?.status === 'completed' ? 'success' : run?.status === 'blocked' ? 'danger' : run?.status === 'rolledBack' ? 'warning' : run?.status === 'running' ? 'accent' : 'neutral'}>
        {info?.status ?? 'Idle'}
      </StatusBadge>
      <div className="timeline-identity">
        <strong>{run ? `Warehouse ${run.comparison.model.warehouseId} · ${info!.currentCompleted}/${run.tasks.length} tasks` : 'Simulation'}</strong>
        <span>{run ? `Elapsed ${run.elapsedSeconds.toFixed(1)} s` : 'Start a run in Planning or Events'}{flowSeconds !== undefined ? ` · Clock ${flowSeconds.toFixed(1)} s` : ''}</span>
      </div>
    </div>

    <div className="timeline-playback">
      <button type="button" className="ui-icon-button timeline-play" aria-label="Pause simulation" title="Pause simulation" disabled={!allowed.pause} onClick={controls.onPause}><Pause size={17} /></button>
      <button type="button" className="ui-icon-button timeline-play" aria-label={run?.status === 'blocked' ? 'Retry simulation' : 'Resume simulation'} title={run?.status === 'blocked' ? 'Retry simulation' : 'Resume simulation'} disabled={!allowed.resume} onClick={controls.onResume}><Play size={17} /></button>
      <div className="timeline-progress">
        <progress aria-label="Run progress" value={run?.status === 'rolledBack' ? 0 : run?.elapsedSeconds ?? 0} max={run?.plan.seconds ?? 1} />
        <span>{run ? `${run.elapsedSeconds.toFixed(1)} / ${run.plan.seconds.toFixed(1)} s · ${Math.round(progress)}%` : 'Waiting for a run'}</span>
      </div>
    </div>

    <div className="timeline-actions">
      <label className="timeline-speed"><Zap size={14} aria-hidden="true" />
        <select aria-label="Playback speed" value={controls.speed} onChange={event => controls.onSpeed(Number(event.target.value))}>
          {[1, 4, 16, 32].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
        </select>
      </label>
      <button type="button" className="ui-button ui-ghost ui-sm" aria-label="Follow forklift" title="Follow forklift" aria-pressed={controls.follow} onClick={controls.onFollow}><SlidersHorizontal size={14} /><span>{controls.follow ? 'Following' : 'Follow'}</span></button>
      <button type="button" className="ui-button ui-ghost ui-sm" aria-label="Events" title="Events" onClick={onEvents}><Zap size={14} /><span>Events</span></button>
      <button type="button" className="ui-button ui-ghost ui-sm" aria-label="Run history" title="Run history" onClick={onHistory} disabled={!run}><History size={14} /><span>Run history</span></button>
      <button type="button" className="ui-button ui-ghost ui-sm" aria-label="Run details" title="Run details" onClick={onDetails}><ListChecks size={14} /><span>Details</span></button>
      <button type="button" className="ui-button ui-danger ui-sm timeline-rollback" disabled={!allowed.rollback} aria-label="Roll back run" title="Roll back run" onClick={controls.onRollback}><RotateCcw size={14} /><span>Roll back</span></button>
    </div>

    {run?.reason ? <p className="timeline-reason" role="status">{english(run.reason)}</p> : null}
    {run?.status === 'rolledBack' ? <p className="timeline-reason">{info!.inventory} · {info!.historyLabel} before rollback</p> : null}
  </section>;
}
