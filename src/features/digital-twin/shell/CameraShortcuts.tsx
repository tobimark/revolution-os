import { Scan, Warehouse, DoorOpen, Blocks } from 'lucide-react';
import type { View } from '../../../logistics-model/Scene';

const views = [
  ['overview', Scan, 'Campus'], ['structure', Warehouse, 'Cutaway'],
  ['doors', DoorOpen, 'Docks'], ['racks', Blocks, 'Racks'],
] as const;

export function CameraShortcuts({view, onView}: {view: View; onView: (view: View) => void}) {
  return <div className="camera-shortcuts" role="group" aria-label="Quick views">
    {views.map(([id, Icon, name]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => onView(id)}>
      <Icon size={17} strokeWidth={1.8}/>{name}
    </button>)}
  </div>;
}
