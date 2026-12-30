import type { ComponentProps } from 'react';
import { WorkspacePanel } from '../shell/WorkspacePanel';
import { BusinessEventDrawer } from './BusinessEventDrawer';

export function EventsPanel({ closing, ...props }: ComponentProps<typeof BusinessEventDrawer> & { closing?: boolean }) {
  return <WorkspacePanel title="Events" closing={closing} className="events-panel"
    subtitle="Scenario timeline, tasks and forklift availability">
    <BusinessEventDrawer {...props} />
  </WorkspacePanel>;
}
