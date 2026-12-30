import { useRef, useState } from 'react';
import { Clock3, Download, ListChecks, LogOut, Pause, Play, Plus, StepForward, Upload } from 'lucide-react';
import type { BusinessEvent, BusinessFlow } from '../../shared/twin/business-flow';
import { appliedBusinessEvents, equipmentAvailable } from '../../shared/twin/business-flow';
import type { ExecutionRun } from '../../shared/twin/execution';
import type { EntitySelection } from '../../shared/twin/inventory';
import { exportJson } from './inventory-data';
import { eventLabels } from '../features/digital-twin/state/executionPresentation';
import { english } from '../features/digital-twin/ui/english';
import { Button, Field, Section, StatusBadge, Textarea } from '../features/digital-twin/ui/controls';

export interface BusinessFlowControls {
  flow: BusinessFlow | null; playing: boolean; run: ExecutionRun | null;
  onImport: (input: unknown) => void; onDemo: () => void; onInject: (events: unknown[]) => void;
  onToggle: () => void; onStep: () => void; onPlan: () => void; onClear: () => void;
}

export function BusinessFlowPanel({ controls: c, onSelect }: {
  expanded?: boolean; controls: BusinessFlowControls; onSelect: (e: EntitySelection) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(''), [injection, setInjection] = useState('');
  const act = (action: () => void) => { try { action(); setError(''); } catch (e) { setError((e as Error).message); } };
  const flow = c.flow, locked = !!c.run && ['running', 'blocked', 'paused'].includes(c.run.status);
  const available = flow ? equipmentAvailable(flow) : true;
  const releases = flow ? flow.scenario.events.filter((event): event is Extract<BusinessEvent, { kind: 'task.release' }> => event.kind === 'task.release') : [];
  const released = flow ? releases.filter(event => event.seconds <= flow.seconds).length : 0;
  const applied = flow ? appliedBusinessEvents(flow).length : 0;

  return <section className="business-flow" aria-label="Scenario timeline">
    <div className="business-flow-status">
      <StatusBadge tone={flow ? (c.playing ? 'accent' : 'neutral') : 'neutral'}>{flow ? (c.playing ? 'Running' : 'Paused') : 'No scenario'}</StatusBadge>
      {flow ? <span className="ui-caption"><span className="ui-code">{flow.scenario.id}</span> · Warehouse {flow.scenario.warehouseId}</span> : null}
      <span className="business-flow-spacer" />
      {flow ? <StatusBadge tone={available ? 'success' : 'danger'}>{available ? 'Forklift ready' : 'Forklift offline'}</StatusBadge> : null}
    </div>

    <div className="business-flow-import">
      <Button variant="outline" disabled={locked || c.playing} onClick={() => act(c.onDemo)}><ListChecks size={15} strokeWidth={1.8} aria-hidden="true" />Load sample</Button>
      <Button variant="outline" disabled={locked || c.playing} onClick={() => file.current?.click()}><Upload size={15} strokeWidth={1.8} aria-hidden="true" />Import JSON</Button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async event => {
        const selected = event.target.files?.[0]; if (!selected) return;
        try {
          if (selected.size > 5 * 1024 * 1024) throw new Error('Choose a scenario file up to 5 MB.');
          const input = JSON.parse(await selected.text());
          act(() => c.onImport(input));
        } catch (err) { setError((err as Error).message); } finally { event.target.value = ''; }
      }} />
    </div>

    {!flow ? <div className="business-flow-empty">
      <p className="ui-note">Explore how new tasks and forklift downtime affect a shift.</p>
      <ol className="business-flow-steps">
        <li><span aria-hidden="true">1</span><div><strong>Load a scenario</strong><small>Use the sample or import a JSON file up to 5 MB.</small></div></li>
        <li><span aria-hidden="true">2</span><div><strong>Advance the clock</strong><small>Step through events to release new tasks into the queue.</small></div></li>
        <li><span aria-hidden="true">3</span><div><strong>Run the batch</strong><small>Choose Run tasks to start. Follow the forklift using the playback bar.</small></div></li>
      </ol>
    </div> : <>
      <Section title="Scenario clock" aside={`${released} / ${releases.length} released`}>
        <div className="business-clock">
          <Clock3 size={15} strokeWidth={1.8} aria-hidden="true" />
          <output aria-label="Scenario time">{flow.seconds.toFixed(1)}</output>
          <span className="business-clock-unit">s</span>
          <span className="ui-caption">{c.playing ? 'Running' : 'Paused'}</span>
          <span className="business-clock-note">{available ? 'Ready for tasks' : 'Waiting for restart'}</span>
        </div>
        <div className="business-flow-actions">
          <Button variant="primary" onClick={() => act(c.onToggle)}>
            {c.playing ? <Pause size={15} strokeWidth={1.8} aria-hidden="true" /> : <Play size={15} strokeWidth={1.8} aria-hidden="true" />}
            {c.playing ? 'Pause clock' : 'Play clock'}
          </Button>
          <Button variant="outline" disabled={c.playing} onClick={() => act(c.onStep)}><StepForward size={15} strokeWidth={1.8} aria-hidden="true" />Next event</Button>
          <Button variant="outline" disabled={locked || c.playing} onClick={() => act(c.onPlan)}><Play size={15} strokeWidth={1.8} aria-hidden="true" />Run tasks</Button>
          <Button variant="outline" onClick={() => exportJson('warehouse-business-scenario.json', flow.scenario)}><Download size={15} strokeWidth={1.8} aria-hidden="true" />Export JSON</Button>
          <Button variant="ghost" disabled={locked || c.playing} onClick={() => act(c.onClear)}><LogOut size={15} strokeWidth={1.8} aria-hidden="true" />Exit scenario</Button>
        </div>
        <p className="ui-caption">Each batch takes up to 10 tasks by priority and orders them by travel and handling time. Due times are for reference. A stopped forklift keeps its load and resumes when available.</p>
      </Section>

      <Section title="Task queue" aside={`${released} / ${releases.length} released`}>
        <ol className="ui-list business-flow-tasks" aria-label="Task queue">
          {releases.map(event => {
            const task = c.run?.tasks.find(item => item.move.requestId === event.request.id);
            const status = flow.completedRequestIds.includes(event.request.id) || task?.status === 'completed' ? 'Completed'
              : event.seconds > flow.seconds ? 'Scheduled'
                : task && c.run?.status !== 'rolledBack'
                  ? c.run?.status === 'blocked' && (task.move.requestId === c.run.resourceTaskId || task === c.run.tasks.find(item => item.status !== 'completed')) ? 'Blocked'
                    : task.status === 'reserved' ? 'Queued' : 'Running'
                  : 'Queued';
            const tone = status === 'Completed' ? 'success' : status === 'Blocked' ? 'danger' : status === 'Scheduled' ? 'neutral' : status === 'Running' ? 'accent' : 'warning';
            return <li key={event.id} data-request-id={event.request.id} data-status={status}>
              <div className="business-task-head">
                <span className="exec-task-code">{event.request.id}</span>
                <strong>{event.request.handlingUnitId}</strong>
                <StatusBadge tone={tone}>{status}</StatusBadge>
              </div>
              <div className="business-task-meta">
                <span>Release {event.seconds} s</span>
                <span>Priority {event.request.priority}</span>
                {event.request.dueSeconds !== undefined ? <span>Due {event.request.dueSeconds} s</span> : null}
                <button type="button" className="ui-link" onClick={() => onSelect({ kind: 'handlingUnit', id: event.request.handlingUnitId })}>Locate pallet</button>
              </div>
            </li>;
          })}
        </ol>
      </Section>

      <Section title="Events" aside={`${applied} / ${flow.scenario.events.length} applied`}>
        <details className="business-flow-events">
          <summary>Event log ({applied} / {flow.scenario.events.length})</summary>
          <ol className="exec-events">
            {flow.scenario.events.map(event => <li key={event.id}>
              <span className="exec-event-time">{event.seconds} s</span>
              <span>{eventLabels[event.kind]}</span>
              <StatusBadge tone={event.seconds <= flow.seconds ? 'success' : 'neutral'}>{event.seconds <= flow.seconds ? 'Applied' : 'Scheduled'}</StatusBadge>
              <small className="ui-caption">{event.id} · {event.source} #{event.sequence}</small>
              {event.kind === 'location.disable' || event.kind === 'location.enable'
                ? <button type="button" className="ui-link" onClick={() => onSelect({ kind: 'location', id: event.locationId })}>{event.locationId}</button>
                : <small className="ui-caption">{event.kind === 'task.release' ? event.request.id : 'resourceId' in event ? event.resourceId : event.locationId}</small>}
            </li>)}
          </ol>
        </details>
        <p className="ui-caption">Events take effect before pickups and drop-offs at the same time. Duplicates are ignored. Conflicting IDs or source sequence numbers reject the import.</p>
      </Section>

      <Section title="Schedule events" aside="Object or array">
        <Field label="Event JSON" hint="Use a future time for events such as equipment.disable or equipment.enable.">
          <Textarea aria-label="Event JSON" rows={5} value={injection} onChange={event => setInjection(event.target.value)} />
        </Field>
        <Button variant="outline" onClick={() => act(() => {
          const events = JSON.parse(injection);
          c.onInject(Array.isArray(events) ? events : [events]);
          setInjection('');
        })}><Plus size={15} strokeWidth={1.8} aria-hidden="true" />Add events</Button>
      </Section>
    </>}
    {error ? <p className="ui-error" role="alert">{english(error)}</p> : null}
  </section>;
}
