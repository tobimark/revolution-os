import { Boxes, Route, Settings2, SquarePlay, LayoutDashboard } from 'lucide-react';
import type { WorkspaceMode } from '../state/workspaceState';

export const workspaceNavItems = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'planning', label: 'Planning', icon: Route },
  { id: 'simulation', label: 'Simulation', icon: SquarePlay },
  { id: 'scene', label: 'Scene', icon: Settings2 },
] as const;

export function NavigationRail({ mode, onNavigate }: {
  mode: WorkspaceMode; onNavigate: (mode: WorkspaceMode) => void;
}) {
  return <nav className="workspace-tabs" aria-label="Workspace">
    {workspaceNavItems.map(({ id, label, icon: Icon }) => <button key={id} type="button"
      aria-pressed={mode === id} onClick={() => onNavigate(id)}>
      <Icon size={17} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span>
    </button>)}
  </nav>;
}
