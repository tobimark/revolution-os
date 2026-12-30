import type { ExecutionRun, RunStatus } from '../../../../shared/twin/execution';
// Mirrors the verified kernel transitions. Planned/idle are UI stages, not persisted run statuses.
const transitions: Record<RunStatus, readonly string[]> = {
  running: ['pause', 'rollback'], paused: ['resume', 'rollback'], blocked: ['resume', 'rollback'], completed: ['rollback'], rolledBack: [],
};
export function executionActions(run: ExecutionRun | null) {
  const allowed = run ? transitions[run.status] : [];
  return { pause: allowed.includes('pause'), resume: allowed.includes('resume'), rollback: allowed.includes('rollback'), inspect: Boolean(run) };
}
