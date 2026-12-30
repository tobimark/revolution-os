import { Download, History, RotateCcw } from 'lucide-react';
import type { EntitySelection } from '../../../../shared/twin/inventory';
import type { ExecutionRun } from '../../../../shared/twin/execution';
import { executionFile, exportJson } from '../../../logistics-model/inventory-data';
import { executionPresentation, taskLabels } from '../state/executionPresentation';
import { english } from '../ui/english';
import { Button, EmptyState, Stat, StatusBadge } from '../ui/controls';
import type { StatusTone } from '../ui/controls';

const toneOf = (run: ExecutionRun): StatusTone => run.status === 'completed' ? 'success' : run.status === 'blocked' ? 'danger'
  : run.status === 'rolledBack' ? 'warning' : run.status === 'running' ? 'accent' : 'warning';

export function ExecutionHistory({ run, onSelect }: { run: ExecutionRun | null; onSelect: (e: EntitySelection) => void }) {
  if (!run) return <EmptyState>Start a run in Planning to see its record here.</EmptyState>;
  const info = executionPresentation(run);
  return <section aria-label="Run record" className="execution-history">
    <div className="history-banner">
      <StatusBadge tone={toneOf(run)}>{info.status}</StatusBadge>
      <strong>Warehouse {run.comparison.model.warehouseId}</strong>
      <span className="ui-caption">{run.variant === 'optimized' ? 'Optimized' : 'Baseline'} · {info.currentCompleted} / {run.tasks.length} tasks</span>
    </div>
    <div className="history-stats">
      <Stat label="Recorded" value={info.historicalCompleted} />
      <Stat label="Current" value={`${info.currentCompleted}/${run.tasks.length}`} />
      <Stat label="Status" value={info.status} />
    </div>
    <dl className="ui-dl">
      <dt>Inventory</dt><dd>{info.inventory}</dd>
      <dt>Run log</dt><dd>{info.historyLabel}{run.status === 'rolledBack' ? ' before rollback' : ''}</dd>
      <dt>Run ID</dt><dd><span className="ui-code">{run.id}</span></dd>
      <dt>Forklift</dt><dd>{run.resourceId}</dd>
      <dt>Elapsed</dt><dd>{run.elapsedSeconds.toFixed(1)} s / {run.plan.seconds.toFixed(1)} s</dd>
    </dl>
    <div className="history-actions">
      <Button variant="primary" onClick={() => exportJson('warehouse-execution.json', executionFile(run))}>
        <Download size={15} strokeWidth={1.8} aria-hidden="true" />Export run
      </Button>
      <span className="ui-caption"><History size={13} strokeWidth={1.8} aria-hidden="true" />JSON backup with inventory</span>
    </div>
    <ol className="exec-tasks history-tasks">
      {run.tasks.map(task => <li key={task.move.requestId} data-task-id={task.move.requestId} data-status={task.status}>
        <div className="exec-task-head">
          <span className="exec-task-code">{task.move.requestId}</span>
          <strong>{task.move.handlingUnitId}</strong>
          <StatusBadge tone={task.status === 'completed' ? 'success' : task.status === 'cancelled' ? 'danger' : task.status === 'reserved' ? 'neutral' : 'accent'}>{taskLabels[task.status]}</StatusBadge>
        </div>
        <div className="exec-task-route"><span>{task.move.fromId.slice(4)}</span><span aria-hidden="true">→</span><span>{task.move.toId.slice(4)}</span></div>
        <div className="exec-task-meta">
          <button type="button" className="ui-link" onClick={() => onSelect({ kind: 'handlingUnit', id: task.move.handlingUnitId })}>Locate pallet {task.move.handlingUnitId}</button>
          <span>Handling {task.move.handlingSeconds.toFixed(1)} s</span>
        </div>
      </li>)}
    </ol>
    <details className="history-events">
      <summary>Event log ({run.events.length})</summary>
      <p className="ui-caption">The log includes actions taken before a rollback. Check Inventory for current locations.</p>
      <ol>{run.events.map(event => <li key={event.seq}>
        <strong>#{event.seq} · {event.seconds.toFixed(1)} s · {event.taskId ?? run.id}</strong>
        <span>{event.kind}</span>
        {event.reason ? <small>{english(event.reason)}</small> : null}
      </li>)}</ol>
    </details>
    <p className="ui-provenance">
      <RotateCcw size={13} strokeWidth={1.8} aria-hidden="true" />
      This browser keeps only the latest run. Export it before starting another run or editing stock. Restoring a run replaces your current inventory.
    </p>
  </section>;
}
