import type { ComponentProps } from 'react';
import { WorkspacePanel } from '../shell/WorkspacePanel';
import { ExecutionHistory } from './ExecutionHistory';

export function HistoryPanel({ closing, ...props }: ComponentProps<typeof ExecutionHistory> & { closing?: boolean }) {
  return <WorkspacePanel title="Run history" closing={closing} className="history-panel"
    subtitle="Latest run, stock changes and event log">
    <ExecutionHistory {...props} />
  </WorkspacePanel>;
}
