import { AlertTriangle, ArrowRight, History, ListChecks, RotateCcw, Timer, Truck, Zap } from 'lucide-react';
import { executionPresentation, eventLabels, taskLabels } from '../state/executionPresentation';
import { english } from '../ui/english';
import { useWorkspaceUi } from '../state/workspaceUi';
import { WorkspacePanel } from '../shell/WorkspacePanel';
import { Button, EmptyState, Section, Stat, StatusBadge } from '../ui/controls';
import type { StatusTone } from '../ui/controls';
import type { ExecutionRun } from '../../../../shared/twin/execution';
import type { BusinessFlow } from '../../../../shared/twin/business-flow';

const runTone = (run: ExecutionRun): StatusTone => run.status === 'completed' ? 'success' : run.status === 'blocked' ? 'danger'
  : run.status === 'rolledBack' ? 'warning' : run.status === 'running' ? 'accent' : 'warning';
const taskTone = (status: keyof typeof taskLabels): StatusTone => status === 'completed' ? 'success'
  : status === 'cancelled' ? 'danger' : status === 'reserved' ? 'neutral' : 'accent';
const stamp = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('en-GB', { hour12: false });
};

export function SimulationPanel({ closing, run, flow }: {
  closing?: boolean; run: ExecutionRun | null; flow: BusinessFlow | null;
}) {
  const ui = useWorkspaceUi();
  const info = run ? executionPresentation(run) : null;
  const pendingEvents = flow ? flow.scenario.events.filter(event => event.seconds > flow.seconds).length : 0;
  return <WorkspacePanel title="Run details" closing={closing} className="execution-panel"
    subtitle={run ? `Warehouse ${run.comparison.model.warehouseId} · ${run.id}` : flow ? `Warehouse ${flow.scenario.warehouseId} · Scenario loaded` : 'Waiting for a run'}
    footer={<>
      <Button variant="outline" onClick={() => ui.setPanel('events')}><Zap size={15} strokeWidth={1.8} aria-hidden="true" />View events</Button>
      <Button variant="outline" disabled={!run} onClick={() => ui.setPanel('history')}><History size={15} strokeWidth={1.8} aria-hidden="true" />View history</Button>
    </>}>
    {!run && !flow ? <EmptyState action={<>
      <Button variant="primary" onClick={() => { ui.setMode('planning'); ui.setPanel('planning'); }}>Open Planning</Button>
      <Button variant="outline" onClick={() => ui.setPanel('events')}>Open Events</Button>
    </>}>
      Run a plan from Planning or load a scenario in Events to start a simulation.
    </EmptyState> : <div className="exec-detail">
      {run && info ? <>
        <div className={`exec-banner is-${run.status}`}>
          <div className="exec-banner-head">
            <StatusBadge tone={runTone(run)}>{info.status}</StatusBadge>
            <strong>Warehouse {run.comparison.model.warehouseId} · {info.currentCompleted}/{run.tasks.length} tasks</strong>
            <span className="exec-banner-variant">{run.variant === 'optimized' ? 'Optimized' : 'Baseline'}</span>
          </div>
          <p className="ui-caption"><span className="ui-code">{run.resourceId}</span> · Started {stamp(run.startedAt)}</p>
        </div>

        <Section title="Progress">
          <div className="exec-stats">
            <Stat label="Done" value={`${info.currentCompleted}/${run.tasks.length}`} />
            <Stat label="Elapsed" value={run.elapsedSeconds.toFixed(1)} unit="s" />
            <Stat label="Planned" value={run.plan.seconds.toFixed(1)} unit="s" />
          </div>
          {flow ? <div className="exec-clock"><Timer size={14} strokeWidth={1.8} aria-hidden="true" /><span>Scenario clock</span><strong>{flow.seconds.toFixed(1)} s</strong><span className="ui-caption">{pendingEvents} pending</span></div> : null}
          {run.status === 'blocked' ? <p role="status" className="exec-reason is-danger"><AlertTriangle size={15} strokeWidth={1.8} aria-hidden="true" /><span>{run.reason ? english(run.reason) : 'Waiting for the forklift or location to become available.'}</span></p> : null}
          {run.status === 'paused' ? <p role="status" className="exec-reason is-warning"><AlertTriangle size={15} strokeWidth={1.8} aria-hidden="true" /><span>Both clocks are paused. Resume from the playback bar.</span></p> : null}
          {run.status === 'completed' ? <p role="status" className="exec-reason is-success"><Timer size={15} strokeWidth={1.8} aria-hidden="true" /><span>All pallets reached their planned locations. All reservations have been released.</span></p> : null}
          {run.status === 'rolledBack' ? <p role="status" className="exec-reason is-warning"><RotateCcw size={15} strokeWidth={1.8} aria-hidden="true" /><span>Tasks cancelled and pre-run inventory restored. Export the event log from Run history.</span></p> : null}
          {run.reason && run.status !== 'blocked' ? <p className="ui-note" role="status">{english(run.reason)}</p> : null}
        </Section>

        <Section title="Tasks" aside={run.tasks.length}>
          <ol className="exec-tasks">
            {run.tasks.map(task => <li key={task.move.requestId} data-task-id={task.move.requestId} data-status={task.status}>
              <div className="exec-task-head">
                <span className="exec-task-code">{task.move.requestId}</span>
                <strong>{task.move.handlingUnitId}</strong>
                <StatusBadge tone={taskTone(task.status)}>{taskLabels[task.status]}</StatusBadge>
              </div>
              <div className="exec-task-route">
                <span>{task.move.fromId.slice(4)}</span><ArrowRight size={13} strokeWidth={1.8} aria-hidden="true" /><span>{task.move.toId.slice(4)}</span>
              </div>
              <div className="exec-task-meta">
                <span>{(task.move.startSeconds / 60).toFixed(2)}–{(task.move.endSeconds / 60).toFixed(2)} min</span>
                <span>{task.move.direction === 'putaway' ? 'Putaway' : 'Retrieval'}</span>
                {task.move.prerequisiteRequestIds.length > 0 ? <span>After {task.move.prerequisiteRequestIds.join(', ')}</span> : null}
              </div>
            </li>)}
          </ol>
        </Section>

        <Section title="Events" aside={flow ? flow.scenario.events.length : 'No scenario'}>
          {flow ? <ol className="exec-events">
            {flow.scenario.events.map(event => <li key={event.id} data-event-id={event.id}>
              <span className="exec-event-time">{event.seconds.toFixed(1)} s</span>
              <span>{eventLabels[event.kind]}</span>
              <StatusBadge tone={event.seconds <= flow.seconds ? 'success' : 'neutral'}>{event.seconds <= flow.seconds ? 'Applied' : 'Scheduled'}</StatusBadge>
            </li>)}
          </ol> : <p className="ui-caption">This run has no scenario. Load one in Events to schedule the next batch.</p>}
        </Section>

        <Section title="Run summary" aside="Latest run">
          <dl className="ui-dl">
            <dt>Status</dt><dd>{info.status}</dd>
            <dt>Run log</dt><dd>{info.historyLabel}{run.status === 'rolledBack' ? ' before rollback' : ''}</dd>
            <dt>Inventory</dt><dd>{info.inventory}</dd>
            <dt>Forklift</dt><dd>{run.status === 'completed' || run.status === 'rolledBack' ? 'Released' : 'Reserved'}</dd>
          </dl>
          <p className="ui-caption">Export this record from Run history before starting a new run. Only the latest run is stored locally.</p>
        </Section>
      </> : <Section title="Events" aside={`${flow?.scenario.events.length ?? 0}`}>
        <p className="ui-caption">Scenario loaded. Open Events to advance the clock and run released tasks.</p>
      </Section>}

      <div className="exec-footnote">
        <ListChecks size={14} strokeWidth={1.8} aria-hidden="true" />
        <span>Use the playback bar to pause, change speed, follow the forklift or roll back this run.</span>
        <Truck size={14} strokeWidth={1.8} aria-hidden="true" />
      </div>
    </div>}
  </WorkspacePanel>;
}
