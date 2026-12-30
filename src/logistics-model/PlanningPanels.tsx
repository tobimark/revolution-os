import { useEffect } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Calculator, Download, RefreshCw, Route } from 'lucide-react';
import { english } from '../features/digital-twin/ui/english';
import { usePlanningState } from '../features/digital-twin/state/featureDrafts';
import type { EntitySelection, InventoryData } from '../../shared/twin/inventory';
import { createWorkload, planMoves } from '../../shared/twin/optimization';
import type { PlannedMove } from '../../shared/twin/optimization';
import { LOCATIONS } from './location-layout';
import { STAGING_AREAS } from './staging-layout';
import { createPlanningModel } from './warehouse-routing';
import { exportJson } from './inventory-data';
import { Button, Field, Input, Select, Section, Stat, StatusBadge } from '../features/digital-twin/ui/controls';

type Select = (selection: EntitySelection) => void;
const message = (error: unknown) => error instanceof Error ? english(error.message) : 'Unable to calculate a plan.';
const minutes = (seconds: number) => `${(seconds / 60).toFixed(2)} min`;
const directionName = (direction: PlannedMove['direction']) => direction === 'putaway' ? 'Putaway' : 'Retrieval';

/** 调度规划的三个阶段：与 useWorkspaceUi().activePanelView 一一对应。 */
export type PlanningStep = 'demand' | 'compare' | 'review';

/**
 * 调度三步工作台的内容层：需求与约束 → 比较与预览 → 审核与提交。
 * 只做查询、比较与预览，不写入库存；提交仍交给 App 的统一确认与执行链路。
 * 外壳（WorkspacePanel / Stepper / 固定底部操作）在 planning/PlanningPanel.tsx。
 */
export function OptimizationPanel({ data, warehouseId, onSelect, onPreview, canExecute = true, step, onStep }: {
  data: InventoryData; warehouseId: string; onSelect: Select;
  onPreview?: (move: PlannedMove | null) => void; canExecute?: boolean;
  step: PlanningStep; onStep: (step: PlanningStep) => void;
}) {
  const { mode, setMode, count, setCount, seed, setSeed, destinationAreaId, setDestinationAreaId, result, setResult, error, setError, warehouse } = usePlanningState();
  useEffect(() => { setResult(previous => previous && (previous.data !== data || previous.warehouseId !== warehouseId) ? null : previous); setError(''); }, [data, warehouseId, setResult, setError]);
  useEffect(() => { if (warehouse.current !== warehouseId) { setDestinationAreaId(''); warehouse.current = warehouseId; } }, [warehouseId, warehouse, setDestinationAreaId]);
  const comparison = result?.data === data && result.warehouseId === warehouseId ? result.comparison : null;
  const recommended = comparison?.[comparison.recommended] ?? null;
  const locked = !canExecute;
  const timeGap = comparison?.baseline ? Math.abs(comparison.baseline.seconds - comparison.optimized.seconds) : null;
  const tied = timeGap !== null && timeGap <= 1e-8;

  const invalidateDraft = () => { setResult(null); onPreview?.(null); setError(''); };
  const compute = (event?: FormEvent) => {
    event?.preventDefault();
    try {
      const requests = createWorkload(data, LOCATIONS, { warehouseId, count, mode, seed, destinationAreaId });
      setResult({ data, warehouseId, comparison: planMoves(data, LOCATIONS, requests, createPlanningModel(warehouseId)) });
      setError('');
      onStep('compare');
    } catch (error) {
      setResult(null);
      setError(message(error));
      onStep('demand');
    }
  };
  const exportPlan = () => { if (comparison) exportJson('warehouse-plan.json', { schemaVersion: 1, inventory: data, comparison, assumptions: PLANNING_ASSUMPTIONS }); };

  return <>
    {/* 三个阶段都挂载草稿表单，保证面板内切换步骤后输入值不丢失；非当前阶段不可见。 */}
    <div className="planning-step" data-step="demand" hidden={step !== 'demand'}>
      <Section title="Batch settings" aside={`Warehouse ${warehouseId}`}>
        <p className="ui-caption">Compare two routes for one forklift using up to 10 pallets from current inventory.</p>
        <form className="planning-form" onChange={invalidateDraft} onSubmit={compute}>
          <Field label="Operation" hint="Putaway moves pallets into racks. Retrieval brings them to staging.">
            <Select aria-label="Task type" value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
              <option value="mixed">Mixed putaway and retrieval</option>
              <option value="putaway">Putaway · Staging → rack</option>
              <option value="retrieve">Retrieval · Rack → staging</option>
            </Select>
          </Field>
          <div className="ui-grid-2">
            <Field label="Tasks (1–10)"><Input aria-label="Task count" type="number" min={1} max={10} required value={Number.isFinite(count) ? count : ''} onChange={event => setCount(event.target.valueAsNumber)} /></Field>
            <Field label="Seed"><Input aria-label="Planning seed" value={seed} required maxLength={100} onChange={event => setSeed(event.target.value)} /></Field>
          </div>
          <Field label="Staging destination" hint="Applies to retrieval tasks only.">
            <Select aria-label="Destination staging area" disabled={mode === 'putaway'} value={destinationAreaId} onChange={event => setDestinationAreaId(event.target.value)}>
              <option value="">Any available staging slot</option>
              {STAGING_AREAS.filter(area => area.warehouseId === warehouseId).map(area => <option key={area.id} value={area.id}>{english(area.name)}</option>)}
            </Select>
          </Field>
          <Button variant="primary" type="submit" block><Calculator size={15} strokeWidth={1.8} aria-hidden="true" />Compare plans</Button>
          {error ? <p role="alert" className="ui-error">{error}</p> : null}
          <p className="ui-caption">Both plans use the same tasks and constraints. Previewing leaves inventory and reservations unchanged.</p>
        </form>
      </Section>
      <details className="planning-assumptions">
        <summary>Model assumptions and limits</summary>
        <p className="ui-provenance">{PLANNING_ASSUMPTIONS}</p>
      </details>
    </div>

    {step === 'compare' && comparison && recommended ? <section className="planning-results" aria-label="Planning results">
      <div className="planning-verdict">
        <div className="planning-verdict-head">
          <StatusBadge tone="accent">{tied ? 'Equal time' : 'Recommended'}</StatusBadge>
          <strong>{comparison.recommended === 'optimized' ? 'Optimized' : 'Baseline'}</strong>
          <span className="planning-verdict-time">{timeGap !== null && !tied ? (timeGap < 0.1 ? '<0.1' : timeGap.toFixed(1)) + ' s faster' : minutes(recommended.seconds)}</span>
        </div>
        <p className="ui-caption">{tied ? 'Both plans finish in the same time. Select Run plan to use the optimized sequence.' : 'Slots are assigned first, then the tasks are sequenced. This may not yield the fastest possible combination.'}</p>
      </div>

      <div className="planning-metrics">
        <Stat label="Duration" value={(recommended.seconds / 60).toFixed(2)} unit="min" />
        <Stat label="Empty" value={recommended.emptyMetres.toFixed(1)} unit="m" />
        <Stat label="Throughput" value={recommended.palletsPerHour.toFixed(1)} unit="pallets/h" />
      </div>

      <table className="planning-table">
        <caption>Plan comparison · {comparison.requests.length} {comparison.requests.length === 1 ? 'task' : 'tasks'}</caption>
        <thead><tr><th scope="col">Metric</th><th scope="col">Baseline</th><th scope="col">Optimized</th></tr></thead>
        <tbody>
          <tr><th scope="row">Duration</th><td>{comparison.baseline ? minutes(comparison.baseline.seconds) : 'Infeasible'}</td><td>{minutes(comparison.optimized.seconds)}</td></tr>
          <tr><th scope="row">Empty (m)</th><td>{comparison.baseline?.emptyMetres.toFixed(1) ?? '—'}</td><td>{comparison.optimized.emptyMetres.toFixed(1)}</td></tr>
          <tr><th scope="row">Loaded (m)</th><td>{comparison.baseline?.loadedMetres.toFixed(1) ?? '—'}</td><td>{comparison.optimized.loadedMetres.toFixed(1)}</td></tr>
          <tr><th scope="row">Pallets/h</th><td>{comparison.baseline?.palletsPerHour.toFixed(1) ?? '—'}</td><td>{comparison.optimized.palletsPerHour.toFixed(1)}</td></tr>
        </tbody>
      </table>
      {comparison.baselineFailure ? <p className="ui-note">Baseline infeasible. {english(comparison.baselineFailure)}</p> : null}

      <ol className="planning-moves">
        {recommended.moves.map(move => <li key={move.requestId}>
          <div className="planning-move-head">
            <span className="planning-move-code">{move.requestId}</span>
            <strong>{move.handlingUnitId}</strong>
            <StatusBadge tone={move.direction === 'putaway' ? 'accent' : 'warning'}>{directionName(move.direction)}</StatusBadge>
            <span className="ui-caption">{(move.startSeconds / 60).toFixed(2)}–{(move.endSeconds / 60).toFixed(2)} min</span>
          </div>
          <div className="planning-move-route">
            <span>From <code className="ui-code">{move.fromId.slice(4)}</code></span>
            <ArrowRight size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>To <code className="ui-code">{move.toId.slice(4)}</code></span>
          </div>
          <div className="planning-move-metrics">
            <span>Empty {move.emptyRoute.metres.toFixed(1)} m</span>
            <span>Loaded {move.loadedRoute.metres.toFixed(1)} m</span>
            <span>Handling {move.handlingSeconds.toFixed(1)} s</span>
          </div>
          {move.prerequisiteRequestIds.length > 0 ? <p className="ui-caption">Complete {move.prerequisiteRequestIds.join(', ')} first to access the lane.</p> : null}
          <div className="planning-move-actions">
            <Button size="sm" variant="ghost" onClick={() => onSelect({ kind: 'handlingUnit', id: move.handlingUnitId })}>Source {move.fromId.slice(4)}</Button>
            <Button size="sm" variant="ghost" onClick={() => onSelect({ kind: 'location', id: move.toId })}>Destination {move.toId.slice(4)}</Button>
            <Button size="sm" variant="outline" onClick={() => onPreview?.(move)}><Route size={14} strokeWidth={1.8} aria-hidden="true" />Preview route {move.requestId}</Button>
          </div>
        </li>)}
      </ol>

      <div className="planning-result-actions">
        <Button variant="outline" onClick={() => compute()}><RefreshCw size={15} strokeWidth={1.8} aria-hidden="true" />Compare plans</Button>
        <Button variant="outline" onClick={exportPlan}><Download size={15} strokeWidth={1.8} aria-hidden="true" />Export plan</Button>
      </div>
      {locked ? <p className="ui-note planning-lock" role="status">You can still compare plans. Finish or roll back the current run to start a new one.</p> : null}
      <p className="ui-provenance">Snapshot {comparison.basis.fingerprint} · Changing stock or warehouses clears this result.</p>
    </section> : null}

    {step === 'review' && comparison && recommended ? <section className="planning-review" aria-label="Review plan">
      <Section title="Summary" aside="Reservations on confirmation">
        <dl className="ui-dl">
          <dt>Warehouse</dt><dd>Warehouse {comparison.model.warehouseId}</dd>
          <dt>Tasks</dt><dd>{comparison.requests.length} · 1 forklift, 1 batch</dd>
          <dt>Recommended</dt><dd>{comparison.recommended === 'optimized' ? 'Optimized' : 'Baseline'}</dd>
          <dt>Duration</dt><dd>{minutes(recommended.seconds)}</dd>
          <dt>Snapshot</dt><dd><span className="ui-code">{comparison.basis.fingerprint}</span></dd>
        </dl>
        <p className="ui-note">Select Run plan to check the warehouse, tasks and duration. Confirm to reserve the forklift and slots and start the simulation.</p>
        {locked ? <p className="ui-note planning-lock" role="status">Finish or roll back the current run to start a new one.</p> : null}
      </Section>
      <Section title="Task list" aside={`${recommended.moves.length}`}>
        <ul className="ui-list">
          {recommended.moves.map(move => <li key={move.requestId}>
            <div className="ui-row-between">
              <strong className="ui-caption">{move.requestId} · {move.handlingUnitId}</strong>
              <StatusBadge tone={move.direction === 'putaway' ? 'accent' : 'warning'}>{directionName(move.direction)}</StatusBadge>
            </div>
            <small className="ui-caption">{move.fromId.slice(4)} → {move.toId.slice(4)} · {(move.startSeconds / 60).toFixed(2)}–{(move.endSeconds / 60).toFixed(2)} min</small>
          </li>)}
        </ul>
      </Section>
      <p className="ui-caption planning-review-hint">Select Back to compare the routes again.</p>
    </section> : null}
  </>;
}

const PLANNING_ASSUMPTIONS = 'Slot assignment and sequencing are each optimized separately. A joint optimum is unproven. One forklift starts at the center of the front cross aisle. Travel speeds are 1.4 m/s empty and 1 m/s loaded. Each turn takes 4 s. Base handling takes 18 s with lift speeds of 0.65/0.48 m/s. Aisle routes exclude swept-path collision checks. All tasks are ready at the start. Slots freed during the batch stay unavailable. Both plans fill deep lanes from the back and retrieve from the front. Sources must be accessible at the start with no reshuffling. The model checks occupancy, obstructions, holds, dimensions, warehouse and destination. It omits weight, traffic, shifts, vehicle bookings, deadlines and costs. Parameters require on-site calibration.';
