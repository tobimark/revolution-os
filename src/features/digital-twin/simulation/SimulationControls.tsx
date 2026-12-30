import type { ExecutionRun } from '../../../../shared/twin/execution';
import { executionActions } from '../state/executionActions';
export interface ExecutionControls {
  run: ExecutionRun | null; speed: number; follow: boolean;
  onPause: () => void; onResume: () => void; onRollback: () => void;
  onSpeed: (speed: number) => void; onFollow: () => void;
}
export function SimulationControls({ controls: c }: { controls: ExecutionControls }) {
  const run = c.run;
  if (!run) return null;
  const allowed = executionActions(run);
  return <div className="simulation-controls">
    <button disabled={!allowed.pause} onClick={c.onPause}>Pause simulation</button>
    <button disabled={!allowed.resume} onClick={c.onResume}>{run.status === 'blocked' ? 'Retry simulation' : 'Resume simulation'}</button>
    <label>Speed<select aria-label="Playback speed" value={c.speed} onChange={e => c.onSpeed(Number(e.target.value))}>{[1, 4, 16, 32].map(s => <option key={s} value={s}>{s}×</option>)}</select></label>
    <button aria-pressed={c.follow} onClick={c.onFollow}>{c.follow ? 'Stop following' : 'Follow forklift'}</button>
    <button disabled={!allowed.rollback} onClick={c.onRollback}>Roll back run</button>
  </div>;
}
