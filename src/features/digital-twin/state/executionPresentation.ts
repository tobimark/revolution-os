import type { ExecutionRun } from '../../../../shared/twin/execution';

const labels = { running: 'Running', paused: 'Paused', blocked: 'Blocked', completed: 'Completed', rolledBack: 'Rolled back' };
export const taskLabels = {
  reserved: 'Reserved', emptyTravel: 'Empty travel', picking: 'Picking up', loadedTravel: 'In transit',
  placing: 'Placing', completed: 'Completed', cancelled: 'Cancelled',
};
export const eventLabels = {
  'task.release': 'Release task',
  'location.disable': 'Close location', 'location.enable': 'Reopen location',
  'equipment.disable': 'Stop forklift', 'equipment.enable': 'Restore forklift',
};

export function executionPresentation(run: ExecutionRun) {
  const historicalCompleted = new Set(run.events.filter(e => e.kind === 'task.completed').map(e => e.taskId)).size;
  return {
    status: labels[run.status],
    currentCompleted: run.tasks.filter(t => t.status === 'completed').length,
    historicalCompleted,
    historyLabel: `${historicalCompleted} ${historicalCompleted === 1 ? 'task' : 'tasks'} completed`,
    inventory: run.status === 'rolledBack' ? 'Pre-run inventory restored' : 'Updated at each pickup and drop-off',
  };
}
